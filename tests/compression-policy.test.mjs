import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseCompressionOutput } from '../src/compression-policy.ts'

test('智能保底开启时，输出体积不得大于原图', () => {
  const original = new Blob([new Uint8Array(100)])
  const encoded = new Blob([new Uint8Array(140)])
  const result = chooseCompressionOutput(original, encoded, true)

  assert.ok(
    result.blob.size <= original.size,
    `压缩后 ${result.blob.size} B，大于原图 ${original.size} B`,
  )
})

test('智能保底关闭时，允许为了格式转换输出更大的文件', () => {
  const original = new Blob([new Uint8Array(100)])
  const encoded = new Blob([new Uint8Array(140)])
  const result = chooseCompressionOutput(original, encoded, false)

  assert.equal(result.blob, encoded)
  assert.equal(result.keptOriginal, false)
})
