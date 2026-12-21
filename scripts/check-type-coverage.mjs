import { execFileSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import typeCoveragePackage from 'type-coverage/package.json' with { type: 'json' }

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const THRESHOLDS = { app: 98.0, node: 98.0 }
const TYPE_COVERAGE_BIN = resolve(
  ROOT,
  'node_modules',
  'type-coverage',
  typeCoveragePackage.bin['type-coverage']
)
const IGNORED_TEST_GLOBS = ['**/*.test.*', '**/*.spec.*', '**/__tests__/**']

function typeCoverageArgs(projectPath) {
  return [
    TYPE_COVERAGE_BIN,
    '--strict',
    '--project',
    projectPath,
    ...IGNORED_TEST_GLOBS.flatMap((pattern) => ['--ignore-files', pattern])
  ]
}

const isDetailMode = process.argv.includes('--detail')

if (isDetailMode) {
  try {
    execFileSync(process.execPath, [...typeCoverageArgs('config/tsconfig.app.json'), '--detail'], {
      stdio: 'inherit',
      cwd: ROOT
    })
    process.exit(0)
  } catch (error) {
    process.exit(typeof error.status === 'number' ? error.status : 1)
  }
}

let hasErrors = false

for (const [project, threshold] of Object.entries(THRESHOLDS)) {
  const projectPath = `config/tsconfig.${project}.json`
  const label = projectPath
  const msg = `Type coverage (${label} >= ${threshold}%) ...`
  try {
    const output = execFileSync(process.execPath, typeCoverageArgs(projectPath), {
      encoding: 'utf-8',
      cwd: ROOT
    })
    const m = output.match(/\((\d+)\s*\/\s*(\d+)\)\s*([\d.]+)%/)
    if (m) {
      const pct = Number(m[3])
      if (pct < threshold) {
        console.error(`${msg} FAILED: ${pct}% < ${threshold}%`)
        hasErrors = true
      } else {
        console.log(`${msg} ${pct}% (OK)`)
      }
    } else {
      // An unparseable report proves nothing about coverage, so it fails the
      // gate instead of warning and passing — the same rule the sibling
      // gates apply to unreadable reports.
      console.error(`${msg} Could not parse:\n${output}`)
      hasErrors = true
    }
  } catch (error) {
    console.error(`${msg} Error: ${error.message}`)
    hasErrors = true
  }
}

process.exit(hasErrors ? 1 : 0)
