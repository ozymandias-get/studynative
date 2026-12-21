import type { AutomationConfig } from '@shared-core/types'

import { getElectronApi } from '@shared/lib/electronApi'

import i18next from 'i18next'

function getAutomationApi() {
  const api = getElectronApi()
  if (!api) throw new Error(i18next.t('error_electron_unavailable'))
  return api.automation
}

export async function generateFocusScript({
  config,
  composerToken
}: {
  config: AutomationConfig
  composerToken?: string
}): Promise<string | null> {
  return getAutomationApi().generateFocusScript(config, composerToken)
}

export async function generateClickSendScript({
  config,
  composerNodeId
}: {
  config: AutomationConfig
  composerNodeId?: string
}): Promise<string | null> {
  const automation = getAutomationApi()
  return composerNodeId === undefined
    ? automation.generateClickSendScript(config)
    : automation.generateClickSendScript(config, composerNodeId)
}

export async function generateAutoSendScript({
  config,
  text,
  submit,
  append
}: {
  config: AutomationConfig
  text: string
  submit: boolean
  append?: boolean
}): Promise<string | null> {
  return getAutomationApi().generateAutoSendScript(config, text, submit, append === true)
}

export async function generateValidateSelectorsScript(
  config: AutomationConfig
): Promise<string | null> {
  return getAutomationApi().generateValidateSelectorsScript(config)
}

export async function generateWaitForSubmitReadyScript({
  config,
  options
}: {
  config: AutomationConfig
  options?: { timeoutMs?: number; settleMs?: number; minimumWaitMs?: number }
}): Promise<string | null> {
  return getAutomationApi().generateWaitForSubmitReadyScript(config, options)
}
