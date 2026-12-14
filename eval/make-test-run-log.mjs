#!/usr/bin/env node
/**
 * Writes reports/test-run.log into a copy of eval/fixtures, for the case "biglog": a test log so long that the tool
 * result reaches the model cut, with the one failing test in the part that is cut (line 612 of 6100). It is made here and
 * not kept in the repository because *.log files are ignored by git.
 *
 *   node eval/make-test-run-log.mjs <folder that holds reports/>
 *
 * eval/run.mjs does this itself when it prepares its copy of the fixtures.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const TESTS = 6100
export const FAILING = 612

export function testRunLog() {
  const lines = ['# test run: suite "orbit-core", 6100 tests, runner 3.2.1', '']
  for (let i = 1; i <= TESTS; i++) {
    const id = `test_${String(i).padStart(4, '0')}`
    const ms = 3 + ((i * 37) % 90)
    if (i === FAILING) {
      lines.push(`2026-12-01T10:${String(Math.floor(i / 60) % 60).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}Z ${id} FAIL AssertionError: expected 42, got 41 (${ms} ms) tests/unit/module_${String(i).padStart(4, '0')}.test.ts`)
    } else {
      lines.push(`2026-12-01T10:${String(Math.floor(i / 60) % 60).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}Z ${id} PASS (${ms} ms) tests/unit/module_${String(i).padStart(4, '0')}.test.ts`)
    }
  }
  lines.push('', `${TESTS} tests, ${TESTS - 1} passed, 1 failed`)
  return `${lines.join('\n')}\n`
}

export function writeTestRunLog(folder) {
  const file = path.join(folder, 'reports', 'test-run.log')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, testRunLog())
  return file
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2]
  if (!folder) {
    console.error('usage: node eval/make-test-run-log.mjs <folder that holds reports/>')
    process.exit(2)
  }
  console.log(writeTestRunLog(folder))
}
