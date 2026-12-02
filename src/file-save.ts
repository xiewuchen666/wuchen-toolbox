import { isTauri } from '@tauri-apps/api/core'
import { join } from '@tauri-apps/api/path'
import { open, save } from '@tauri-apps/plugin-dialog'
import { readDir, writeFile } from '@tauri-apps/plugin-fs'
import { chooseSaveBackend } from './save-route'
import { uniqueNames } from './file-names'

export type SaveableFile = {
  blob: Blob
  name: string
}

const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() || 'png'

function browserDownload({ blob, name }: SaveableFile) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function saveOneFile(file: SaveableFile): Promise<boolean> {
  if (chooseSaveBackend(isTauri()) === 'browser') {
    browserDownload(file)
    return true
  }

  const extension = extensionOf(file.name)
  const destination = await save({
    title: '保存压缩图片',
    defaultPath: file.name,
    filters: [{ name: `${extension.toUpperCase()} 图片`, extensions: [extension] }],
  })
  if (!destination) return false
  await writeFile(destination, new Uint8Array(await file.blob.arrayBuffer()))
  return true
}

export async function saveManyFiles(files: SaveableFile[]): Promise<number> {
  if (!files.length) return 0
  if (chooseSaveBackend(isTauri()) === 'browser') {
    files.forEach((file, index) => window.setTimeout(() => browserDownload(file), index * 180))
    return files.length
  }

  const directory = await open({
    title: '选择图片保存文件夹',
    directory: true,
    multiple: false,
  })
  if (!directory) return 0

  const existing = await readDir(directory)
  const names = uniqueNames(files.map((file) => file.name), existing.map((entry) => entry.name))
  let savedCount = 0
  const failures: string[] = []

  for (let index = 0; index < files.length; index += 1) {
    const finalName = names[index]
    // 单张写入失败不应中断其余文件，记录实际成功数让用户知道。
    try {
      const destination = await join(directory, finalName)
      await writeFile(destination, new Uint8Array(await files[index].blob.arrayBuffer()), { createNew: true })
      savedCount += 1
    } catch (error) {
      failures.push(`${finalName}：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  if (failures.length) throw new Error(`已保存 ${savedCount}/${files.length} 张，失败 ${failures.length} 张。${failures.join('；')}`)
  return savedCount
}
