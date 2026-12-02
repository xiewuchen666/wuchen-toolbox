import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stripTypeScriptTypes } from 'node:module'
import { uniqueNames } from '../src/file-names.ts'

async function loadSource(path, prefix = '') {
  const source = await readFile(new URL(path, import.meta.url), 'utf8')
  const js = stripTypeScriptTypes(source).replace(/^import .*$/gm, '')
    .replace("new URL('./codec-worker.ts', import.meta.url)", "'mock-worker'")
  return import('data:text/javascript;base64,' + Buffer.from(prefix + js).toString('base64'))
}

test('批量保存避开已有文件和大小写冲突，竞态下也不覆盖，并报告失败', async () => {
  assert.deepEqual(uniqueNames(['Photo.jpg', 'photo.jpg'], ['PHOTO.JPG']), ['Photo(1).jpg', 'photo(2).jpg'])
  const directory = await mkdtemp(join(tmpdir(), 'toolbox-save-'))
  const original = 'existing image'
  let race = false
  globalThis.saveTest = {
    isTauri: () => true,
    chooseSaveBackend: () => 'native',
    join, uniqueNames,
    open: async () => directory,
    save: async () => null,
    readDir: async () => (await readdir(directory)).map(name => ({ name })),
    writeFile: async (path, bytes, options) => {
      assert.equal(options.createNew, true)
      if (race && path.endsWith('race.jpg')) await writeFile(path, original)
      await writeFile(path, bytes, { flag: options.createNew ? 'wx' : 'w' })
    },
  }
  try {
    await writeFile(join(directory, 'PHOTO.jpg'), original)
    const { saveManyFiles } = await loadSource('../src/file-save.ts', 'const {isTauri,chooseSaveBackend,join,uniqueNames,open,save,readDir,writeFile}=globalThis.saveTest;\n')
    const file = name => ({name, blob: new Blob(['new image'])})
    assert.equal(await saveManyFiles([file('photo.jpg'), file('Photo.jpg')]), 2)
    assert.equal(await readFile(join(directory, 'PHOTO.jpg'), 'utf8'), original)
    assert.equal(await readFile(join(directory, 'photo(1).jpg'), 'utf8'), 'new image')
    assert.equal(await readFile(join(directory, 'Photo(2).jpg'), 'utf8'), 'new image')
    race = true
    await assert.rejects(saveManyFiles([file('race.jpg'), file('next.jpg')]), /已保存 1\/2 张，失败 1 张/)
    assert.equal(await readFile(join(directory, 'race.jpg'), 'utf8'), original)
    assert.equal(await readFile(join(directory, 'next.jpg'), 'utf8'), 'new image')
  } finally {
    delete globalThis.saveTest
    await rm(directory, { recursive: true, force: true })
  }
})

test('Worker 致命错误后重建，同步发送失败后仍可继续编码', async () => {
  const previous = globalThis.Worker
  const workers = []
  globalThis.Worker = class {
    constructor() { workers.push(this) }
    terminate() { this.terminated = true }
    postMessage(message) {
      if (this.throwOnSend) throw new Error('send failed')
      this.request = message
    }
  }
  try {
    const { encodeInWorker } = await loadSource('../src/codec-client.ts')
    const encode = () => encodeInWorker({data: new Uint8ClampedArray(4)}, 'image/jpeg', 86)
    const first = encode()
    workers[0].onerror({message:'startup failed'})
    await assert.rejects(first, /startup failed/)
    assert.equal(workers[0].terminated, true)
    const second = encode()
    assert.equal(workers.length, 2)
    workers[1].onmessage({data:{id:workers[1].request.id, buffer:new ArrayBuffer(1), engine:'MozJPEG'}})
    assert.equal((await second).engine, 'MozJPEG')
    workers[1].throwOnSend = true
    await assert.rejects(encode(), /send failed/)
    workers[1].throwOnSend = false
    const third = encode()
    workers[1].onmessageerror()
    await assert.rejects(third, /could not be read/)
    assert.equal(workers[1].terminated, true)
  } finally {
    globalThis.Worker = previous
  }
})

test('真实批次处理函数在等待期间锁定参数和队列，并始终释放锁', async () => {
  const source = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const names = ['changeQuality', 'changeFormat', 'changeMaxDimension', 'changeNeverEnlarge', 'resetSettings', 'addFiles', 'runAll', 'removeTask', 'clearAll']
  const handlers = names.map(name => {
    const start = source.indexOf(`  const ${name} =`)
    const end = source.indexOf('\n  const ', start + 1)
    assert.ok(start >= 0 && end > start)
    return source.slice(start, end)
  }).join('\n')
  const mutations = []
  const batchRunningRef = {current:false}
  let finish
  const pending = new Promise(resolve => { finish = resolve })
  const env = {
    batchRunningRef, tasks:[{id:'one'}], selectedId:null,
    runTask: () => pending,
    setIsBatchRunning: () => {}, setFormatOpen: () => {}, notify: () => {},
    ...Object.fromEntries(['setQuality','setFormat','setMaxDimension','setNeverEnlarge','invalidateResults','setTasks','setSelectedId'].map(name => [name, () => mutations.push(name)])),
  }
  const make = new Function(...Object.keys(env), stripTypeScriptTypes(handlers) + `\nreturn {${names.join(',')}}`)
  const actions = make(...Object.values(env))
  const running = actions.runAll()
  assert.equal(batchRunningRef.current, true)
  actions.changeQuality(50)
  actions.changeFormat('image/png')
  actions.changeMaxDimension(1280)
  actions.changeNeverEnlarge()
  actions.resetSettings()
  actions.addFiles([])
  actions.removeTask('one')
  actions.clearAll()
  await actions.runAll()
  assert.deepEqual(mutations, [])
  finish()
  await running
  assert.equal(batchRunningRef.current, false)
  actions.changeQuality(50)
  assert.deepEqual(mutations, ['setQuality','invalidateResults'])
  env.runTask = async () => { throw new Error('unexpected failure') }
  const failing = make(...Object.values(env))
  await assert.rejects(failing.runAll(), /unexpected failure/)
  assert.equal(batchRunningRef.current, false)
})
