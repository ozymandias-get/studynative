/**
 * StudyNative agent-context generator CLI.
 *
 * Usage:
 *   node agent-context/scripts/generate.mjs [--mode=working-tree|tracked]
 *
 * Default mode is tracked (files present in the Git index and on disk). Use
 * --mode=working-tree to include untracked, non-ignored files locally.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { CONTEXT_DIR, DEFAULT_MODE, normalizeMode, ROOT } from './lib/config.mjs'
import { buildAgentContext, loadDefinitions, validateCuratedReferences } from './lib/manifest.mjs'
import { writeOutputsAtomically } from './lib/path-safety.mjs'
import { renderOutputs } from './lib/renderers.mjs'

export function parseModeArgs(argv) {
  let mode = process.env.AGENT_CONTEXT_MODE || DEFAULT_MODE
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--mode' && index + 1 < argv.length) {
      mode = argv[index + 1]
      index += 1
    } else if (argument.startsWith('--mode=')) {
      mode = argument.slice('--mode='.length)
    } else if (argument === '--help' || argument === '-h') {
      return { mode: normalizeMode(mode), help: true }
    } else {
      throw new Error(`Unknown argument: ${argument}`)
    }
  }
  return { mode: normalizeMode(mode), help: false }
}

export async function generateProject({
  root = ROOT,
  contextDir = CONTEXT_DIR,
  mode = DEFAULT_MODE,
  definitions
} = {}) {
  const normalizedMode = normalizeMode(mode)
  const model = await buildAgentContext({
    root,
    mode: normalizedMode,
    definitions
  })
  const curatedErrors = validateCuratedReferences(model)
  if (curatedErrors.length > 0) {
    const error = new Error(
      `Curated agent-context definitions contain ${curatedErrors.length} error(s):\n${curatedErrors
        .map((item) => ` - ${item}`)
        .join('\n')}`
    )
    error.code = 'CURATED_REFERENCE_ERROR'
    throw error
  }
  const effectiveDefinitions = definitions ? loadDefinitions(definitions) : model.definitions
  model.definitions = effectiveDefinitions
  const outputs = await renderOutputs({ manifest: model.manifest, model, root })
  const changed = writeOutputsAtomically(root, contextDir, outputs)
  return { changed, manifest: model.manifest, outputs, model }
}

async function main() {
  try {
    const parsed = parseModeArgs(process.argv.slice(2))
    if (parsed.help) {
      process.stdout.write(
        'Usage: node agent-context/scripts/generate.mjs [--mode=working-tree|tracked]\n'
      )
      return
    }
    const result = await generateProject({ mode: parsed.mode })
    process.stdout.write(
      `[agent-context] mode=${parsed.mode} — ${result.outputs.size} dosya kontrol edildi, ${
        result.changed.length
      } dosya guncellendi.${result.changed.length > 0 ? ` (${result.changed.join(', ')})` : ''}\n`
    )
  } catch (error) {
    process.stderr.write(`[agent-context] generate failed: ${error.message}\n`)
    process.exitCode = 1
  }
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (entry === fileURLToPath(import.meta.url)) {
  await main()
}
