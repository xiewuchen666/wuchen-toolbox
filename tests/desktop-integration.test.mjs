import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chooseSaveBackend } from '../src/save-route.ts'

test('Tauri 桌面版必须使用系统文件保存能力', () => {
  assert.equal(chooseSaveBackend(true), 'native')
  assert.equal(chooseSaveBackend(false), 'browser')
})

test('Tauri Windows 窗口必须把文件拖放事件交给网页', async () => {
  const config = JSON.parse(await readFile(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'))
  assert.equal(
    config.app.windows[0].dragDropEnabled,
    false,
    'dragDropEnabled 默认值会拦截网页的 drop 事件',
  )
})
