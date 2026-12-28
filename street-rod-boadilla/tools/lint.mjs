import { fileURLToPath } from 'node:url'
import ts from 'typescript-parser'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import * as prettier from 'prettier'

export function lintSource(path, text) {
  const issues = []
  const lines = text.split(/\r\n|[\n\r\u2028\u2029]/)
  if (lines.at(-1) === '') lines.pop()
  if (lines.length > 500) issues.push(`${path}:1 file has ${lines.length} lines (maximum 500)`)
  if (/\.(css|html)$/.test(path)) return issues
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  const line = pos => source.getLineAndCharacterOfPosition(pos).line + 1
  function visit(node) {
    if (ts.isFunctionLike(node) && node.body) {
      const start = line(node.getStart(source))
      const count = line(node.end - 1) - start + 1
      if (count > 50) issues.push(`${path}:${start} ${node.name?.getText(source) ?? 'function'} has ${count} lines (maximum 50)`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return issues
}

async function run(mode) {
  const paths = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '.'], {
    encoding: 'utf8',
  }).split('\0')
  const config = await prettier.resolveConfig('package.json')
  let count = 0
  for (const path of new Set(paths)) {
    if (!/\.(?:[cm]?[jt]sx?|css|html)$/i.test(path)) continue
    // The index still lists working-tree deletions until they are staged.
    if (!existsSync(path)) continue
    const text = readFileSync(path, 'utf8')
    count++
    if (mode === 'lint') {
      for (const issue of lintSource(path, text)) {
        console.error(issue)
        process.exitCode = 1
      }
    } else {
      const formatted = await prettier.format(text, { ...config, filepath: path })
      if (formatted === text) continue
      if (mode === 'write') writeFileSync(path, formatted)
      else {
        console.error(`${path} needs formatting`)
        process.exitCode = 1
      }
    }
  }
  console.log(`${mode}: ${count} files`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await run(process.argv[2] ?? 'lint')
