import test from 'node:test'
import assert from 'node:assert/strict'
import { lintSource } from '../tools/lint.mjs'

const block = lines => '{\n' + '  work()\n'.repeat(lines - 2) + '}'

for (const prefix of [
  'function run() ',
  'const run = () => ',
  'class Task { run() ',
  'class Task { constructor() ',
  'class Task { get value() ',
  'class Task { run = async () => ',
  'const task = { run() ',
]) {
  test('50 lines are allowed and 51 fail for ' + prefix, () => {
    const source = n => prefix + block(n) + (prefix.includes('{') ? ' }' : '')
    assert.deepEqual(lintSource('sample.ts', source(50)), [])
    assert.match(lintSource('sample.ts', source(51)).join(), /51 lines/)
  })
}

test('500 lines are allowed and 501 fail, including comments and blanks', () => {
  const source = '// comment\n\n'.repeat(250)
  assert.deepEqual(lintSource('sample.mjs', source), [])
  assert.match(lintSource('sample.mjs', source + 'run()').join(), /501 lines/)
})
