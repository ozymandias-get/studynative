/**
 * AST-based IPC channel analysis.
 *
 * Links channel definitions with contract maps, preload methods, renderer
 * adapters, main handlers and tests without raw string-grep matching.
 */
import path from 'node:path'

import ts from 'typescript'

import { isTestFile, scriptKindFor } from './file-classification.mjs'
import { compareStrings, uniqueSorted } from './util.mjs'

function lineOf(sourceFile, node) {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
}

function parseChannelFile(file, text) {
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const channels = []
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || declaration.name.text !== 'IPC_CHANNELS') continue
      let initializer = declaration.initializer
      if (initializer && ts.isAsExpression(initializer)) initializer = initializer.expression
      if (!initializer || !ts.isObjectLiteralExpression(initializer)) continue
      for (const property of initializer.properties) {
        if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) continue
        if (!ts.isStringLiteral(property.initializer)) continue
        channels.push({
          key: property.name.text,
          value: property.initializer.text,
          line: lineOf(sourceFile, property)
        })
      }
    }
  }
  return { sourceFile, channels }
}

function channelKeyFromNode(node) {
  if (!node) return null
  if (ts.isPropertyAccessExpression(node)) {
    const name = node.name.text
    const left = node.expression
    if (ts.isIdentifier(left) && left.text === 'IPC_CHANNELS') return name
    if (
      ts.isPropertyAccessExpression(left) &&
      ts.isIdentifier(left.name) &&
      left.name.text === 'IPC_CHANNELS'
    ) {
      return name
    }
  }
  return null
}

function collectChannelTokens(sourceFile, options = {}) {
  const { includeStringLiterals = null, skipNodes = new WeakSet() } = options
  const tokens = []
  const visit = (node) => {
    const key = channelKeyFromNode(node)
    if (key) {
      tokens.push({ key, line: lineOf(sourceFile, node) })
    } else if (
      includeStringLiterals &&
      ts.isStringLiteral(node) &&
      includeStringLiterals.values.has(node.text) &&
      !skipNodes.has(node)
    ) {
      tokens.push({
        key: includeStringLiterals.values.get(node.text),
        line: lineOf(sourceFile, node),
        literal: true
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return tokens
}

function parseContractFile(file, text, valueToKey) {
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const contracts = new Map()
  const visit = (node) => {
    if (
      ts.isInterfaceDeclaration(node) &&
      ['IpcInvokeRequestMap', 'IpcEventMap'].includes(node.name.text)
    ) {
      const type = node.name.text === 'IpcInvokeRequestMap' ? 'invoke' : 'event'
      for (const member of node.members) {
        if (!ts.isPropertySignature(member) || !member.name) continue
        let key = null
        if (
          ts.isComputedPropertyName(member.name) &&
          ts.isPropertyAccessExpression(member.name.expression)
        ) {
          key = channelKeyFromNode(member.name.expression)
        } else if (ts.isStringLiteral(member.name)) {
          key = valueToKey.get(member.name.text) || null
        }
        if (!key) continue
        if (!contracts.has(key)) contracts.set(key, [])
        contracts.get(key).push({ file, line: lineOf(sourceFile, member), type })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return contracts
}

function collectPreloadMethods(file, text) {
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const methods = []
  const walkObject = (objectLiteral, prefix) => {
    for (const property of objectLiteral.properties) {
      if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name)) {
        const name = prefix ? `${prefix}.${property.name.text}` : property.name.text
        if (ts.isObjectLiteralExpression(property.initializer)) {
          walkObject(property.initializer, name)
          continue
        }
        if (
          ts.isArrowFunction(property.initializer) ||
          ts.isFunctionExpression(property.initializer)
        ) {
          const bodyTokens = collectChannelTokens(sourceFile)
          const tokensInBody = []
          // Re-collect tokens inside only this function body.
          const visit = (node) => {
            const key = channelKeyFromNode(node)
            if (key) tokensInBody.push({ key, line: lineOf(sourceFile, node) })
            ts.forEachChild(node, visit)
          }
          visit(property.initializer)
          if (tokensInBody.length === 0) continue
          const mode = detectPreloadMode(property.initializer)
          for (const token of tokensInBody) {
            methods.push({
              file,
              method: name,
              line: token.line,
              mode,
              channelKey: token.key
            })
          }
          void bodyTokens
        }
      } else if (ts.isMethodDeclaration(property) && ts.isIdentifier(property.name)) {
        const name = prefix ? `${prefix}.${property.name.text}` : property.name.text
        const line = lineOf(sourceFile, property)
        methods.push({
          file,
          method: name,
          line,
          mode: detectPreloadMode(property),
          channelKey: null
        })
      } else if (ts.isGetAccessorDeclaration(property) && ts.isIdentifier(property.name)) {
        // Getter without an IPC channel (e.g. platform) is ignored.
      }
    }
  }
  const findObject = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'electronApi' &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      walkObject(node.initializer, '')
    }
    ts.forEachChild(node, findObject)
  }
  findObject(sourceFile)
  return methods.filter((method) => method.channelKey)
}

function detectPreloadMode(node) {
  let mode = 'invoke'
  const visit = (current) => {
    if (ts.isCallExpression(current) && ts.isIdentifier(current.expression)) {
      if (current.expression.text === 'onEvent') mode = 'event'
      else if (current.expression.text === 'typedSend') mode = 'send'
      else if (current.expression.text === 'typedInvoke') mode = 'invoke'
    }
    ts.forEachChild(current, visit)
  }
  visit(node)
  return mode
}

function enclosingFunctionName(node) {
  let current = node
  while (current) {
    if (ts.isFunctionDeclaration(current) && current.name) return current.name.text
    if (
      ts.isVariableDeclaration(current) &&
      ts.isIdentifier(current.name) &&
      current.initializer &&
      (ts.isArrowFunction(current.initializer) || ts.isFunctionExpression(current.initializer))
    ) {
      return current.name.text
    }
    current = current.parent
  }
  return ''
}

function collectElectronHandlerRefs(file, text, valueToKey) {
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const refs = []
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      let callKind = ''
      if (ts.isIdentifier(node.expression) && node.expression.text === 'registerIpcHandler') {
        callKind = 'registerIpcHandler'
      } else if (
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === 'ipcMain' &&
        ['on', 'once', 'handle'].includes(node.expression.name.text)
      ) {
        callKind = `ipcMain.${node.expression.name.text}`
      }
      if (callKind && node.arguments.length > 0) {
        const firstArgument = node.arguments[0]
        let key = channelKeyFromNode(firstArgument)
        if (!key && ts.isStringLiteral(firstArgument)) {
          key = valueToKey.get(firstArgument.text) || null
        }
        if (key) {
          refs.push({
            file,
            line: lineOf(sourceFile, node),
            channelKey: key,
            method: callKind,
            symbol: enclosingFunctionName(node)
          })
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return refs
}

function collectRendererApiRefs(file, text, preloadMethods, preloadLeafToChannels) {
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const channels = new Set()
  const lookalikeBridgeClient =
    file.startsWith('src/platform/electron/') ||
    /getElectronApi|electronAPI|useElectron|getAiViewClient/.test(text)
  const visit = (node) => {
    if (ts.isPropertyAccessExpression(node) && lookalikeBridgeClient) {
      const chain = node.getText(sourceFile)
      for (const method of preloadMethods) {
        if (chain === method.method || chain.endsWith(`.${method.method}`)) {
          channels.add(method.channelKey)
        }
      }
      const name = node.name.text
      const mapped = preloadLeafToChannels.get(name)
      if (mapped) {
        for (const key of mapped) channels.add(key)
      }
    }
    const key = channelKeyFromNode(node)
    if (key) channels.add(key)
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return channels
}

function collectTestChannelRefs(file, text, valueToKey) {
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const channels = new Set()
  const visit = (node) => {
    const key = channelKeyFromNode(node)
    if (key) channels.add(key)
    if (ts.isStringLiteral(node)) {
      const mapped = valueToKey.get(node.text)
      if (mapped) channels.add(mapped)
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return channels
}

/**
 * Build the rich IPC index from discovered files and their texts.
 */
export function analyzeIpc({ files, texts }) {
  const definitionFile = 'shared/constants/ipcChannels.ts'
  if (!texts.has(definitionFile)) {
    return { channels: [], definitionFile, contractFile: 'shared/types/ipcContract.ts' }
  }
  const parsedDefinitions = parseChannelFile(definitionFile, texts.get(definitionFile))
  const definitions = parsedDefinitions.channels
  const valueToKey = new Map(definitions.map((channel) => [channel.value, channel.key]))
  const keyToDefinition = new Map(definitions.map((channel) => [channel.key, channel]))

  const contractFile = 'shared/types/ipcContract.ts'
  const contracts = texts.has(contractFile)
    ? parseContractFile(contractFile, texts.get(contractFile), valueToKey)
    : new Map()

  const preloadFile = 'electron/preload/index.ts'
  const preloadMethods = texts.has(preloadFile)
    ? collectPreloadMethods(preloadFile, texts.get(preloadFile))
    : []

  const handlerRefs = []
  const rendererRefs = new Map()
  const testRefs = new Map()
  const preloadLeafToChannels = new Map()
  for (const method of preloadMethods) {
    if (!keyToDefinition.has(method.channelKey)) continue
    const leaf = method.method.split('.').pop()
    if (!preloadLeafToChannels.has(leaf)) preloadLeafToChannels.set(leaf, new Set())
    preloadLeafToChannels.get(leaf).add(method.channelKey)
  }

  for (const file of files) {
    if (!/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(file)) continue
    const text = texts.get(file) || ''
    if (
      file.startsWith('electron/') &&
      !file.startsWith('electron/preload/') &&
      !isTestFile(file)
    ) {
      handlerRefs.push(...collectElectronHandlerRefs(file, text, valueToKey))
    }
    if (file.startsWith('src/') && !isTestFile(file)) {
      const keys = collectRendererApiRefs(file, text, preloadMethods, preloadLeafToChannels)
      for (const key of keys) {
        if (!keyToDefinition.has(key)) continue
        if (!rendererRefs.has(key)) rendererRefs.set(key, [])
        rendererRefs.get(key).push(file)
      }
    }
    if (isTestFile(file)) {
      for (const key of collectTestChannelRefs(file, text, valueToKey)) {
        if (!keyToDefinition.has(key)) continue
        if (!testRefs.has(key)) testRefs.set(key, [])
        testRefs.get(key).push(file)
      }
    }
  }

  const channels = definitions.map((definition) => {
    const contractEntries = contracts.get(definition.key) || []
    const preload = preloadMethods
      .filter((method) => method.channelKey === definition.key)
      .map(({ file, method, line, mode }) => ({ file, method, line, mode }))
      .sort((left, right) => compareStrings(left.method, right.method) || left.line - right.line)
    const handlers = handlerRefs
      .filter((entry) => entry.channelKey === definition.key)
      .map(({ file, line, method, symbol }) => ({ file, line, method, symbol }))
      .sort(
        (left, right) =>
          compareStrings(left.file, right.file) ||
          left.line - right.line ||
          compareStrings(left.method, right.method)
      )
    let channelType = contractEntries[0]?.type || 'unknown'
    if (
      channelType === 'unknown' &&
      handlers.some((handler) => handler.method === 'registerIpcHandler')
    ) {
      channelType = 'invoke'
    } else if (
      channelType === 'unknown' &&
      (handlers.some((handler) => handler.method === 'ipcMain.on') ||
        preload.some((method) => method.mode === 'event' || method.mode === 'send'))
    ) {
      channelType = 'send'
    }
    return {
      key: definition.key,
      value: definition.value,
      line: definition.line,
      definitionFile,
      channelType,
      contract: contractEntries.length > 0 ? contractEntries[0] : null,
      contracts: contractEntries,
      preloadMethods: preload,
      mainHandlers: handlers,
      rendererAdapters: uniqueSorted(rendererRefs.get(definition.key) || []),
      tests: uniqueSorted(testRefs.get(definition.key) || [])
    }
  })
  channels.sort((left, right) => compareStrings(left.key, right.key))
  return { channels, definitionFile, contractFile }
}
