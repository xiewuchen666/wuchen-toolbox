import test from 'node:test'
import assert from 'node:assert/strict'
import { uniqueNames } from '../src/file-names.ts'

test('批量保存时同名文件不得互相覆盖，应追加序号', () => {
  const result = uniqueNames(['photo.jpg', 'photo.jpg', 'photo.jpg'])
  assert.deepEqual(result, ['photo.jpg', 'photo(1).jpg', 'photo(2).jpg'])
})

test('不同扩展名的同名基础名互不影响', () => {
  const result = uniqueNames(['photo.jpg', 'photo.png', 'photo.webp'])
  assert.deepEqual(result, ['photo.jpg', 'photo.png', 'photo.webp'])
})

test('不同文件名的输出保持原名', () => {
  const result = uniqueNames(['a.jpg', 'b.png', 'c.webp'])
  assert.deepEqual(result, ['a.jpg', 'b.png', 'c.webp'])
})
