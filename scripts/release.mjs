import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [command, platform] = process.argv.slice(2)
const tag = process.env.GITHUB_REF_NAME ?? ''
const repository = process.env.GITHUB_REPOSITORY ?? ''
const version = tag.slice(1)
const assets = 'release-assets'
const name = `wuchen-toolbox_${version}`
const macInstaller = `${name}_mac_universal.dmg`
const macUpdate = `${name}_mac_universal.app.tar.gz`
const windowsInstaller = `${name}_windows_x64-setup.exe`

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function validateVersion() {
  const cargo = readFileSync('src-tauri/Cargo.toml', 'utf8')
  const versions = [
    readJson('package.json').version,
    readJson('package-lock.json').packages[''].version,
    readJson('src-tauri/tauri.conf.json').version,
    cargo.match(/^version = "([^"]+)"$/m)?.[1],
  ]
  if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag) || versions.some(value => value !== version)) {
    throw new Error(`发布标签 ${tag} 必须与所有项目版本一致，当前为 ${versions.join(', ')}`)
  }
}

function collectFile(directory, suffix, output, signed = false) {
  const files = readdirSync(directory).filter(file => file.endsWith(suffix))
  if (files.length !== 1) throw new Error(`${directory} 中应当恰好有一个 ${suffix} 文件`)
  const source = join(directory, files[0])
  copyFileSync(source, join(assets, output))
  if (signed) copyFileSync(`${source}.sig`, join(assets, `${output}.sig`))
}

validateVersion()

if (command === 'collect') {
  mkdirSync(assets, { recursive: true })
  if (platform === 'mac') {
    const bundle = 'src-tauri/target/universal-apple-darwin/release/bundle'
    collectFile(join(bundle, 'dmg'), '.dmg', macInstaller)
    collectFile(join(bundle, 'macos'), '.app.tar.gz', macUpdate, true)
  } else if (platform === 'windows') {
    const bundle = 'src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis'
    collectFile(bundle, '-setup.exe', windowsInstaller, true)
  } else {
    throw new Error(`未知发布平台 ${platform}`)
  }
} else if (command === 'manifest') {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('缺少 GitHub 发布仓库')
  const endpoint = readJson('src-tauri/tauri.conf.json').plugins.updater.endpoints[0]
  const release = `https://github.com/${repository}/releases`
  if (endpoint !== `${release}/latest/download/latest.json`) throw new Error('应用更新源与发布仓库不一致')
  for (const file of [macInstaller, macUpdate, windowsInstaller]) {
    if (!readFileSync(join(assets, file)).length) throw new Error(`构建文件为空 ${file}`)
  }
  const updateAsset = file => {
    const signature = readFileSync(join(assets, `${file}.sig`), 'utf8').trim()
    if (!signature) throw new Error(`更新签名为空 ${file}`)
    return { signature, url: `${release}/download/${tag}/${encodeURIComponent(file)}` }
  }
  const mac = updateAsset(macUpdate)
  writeFileSync(join(assets, 'latest.json'), JSON.stringify({
    version,
    pub_date: new Date().toISOString(),
    platforms: {
      'darwin-aarch64': mac,
      'darwin-x86_64': mac,
      'windows-x86_64': updateAsset(windowsInstaller),
    },
  }, null, 2) + '\n')
} else if (command !== 'validate') {
  throw new Error(`未知发布命令 ${command}`)
}
