import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')

test('界面文字字号不得小于 11px', () => {
  const undersized = [...css.matchAll(/font-size:\s*([0-9.]+)px/g)]
    .map((match) => Number(match[1]))
    .filter((size) => size < 11)

  assert.deepEqual(undersized, [], `发现过小字号：${undersized.join(', ')}px`)
})

test('辅助文字必须使用统一的清晰文本色', () => {
  assert.match(css, /--text-muted:\s*#[0-9a-f]{6}/i)
  assert.match(css, /--text-subtle:\s*#[0-9a-f]{6}/i)
})
