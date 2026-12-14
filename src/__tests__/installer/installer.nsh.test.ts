/**
 * Static contract check for the NSIS include plus the installed
 * electron-builder template order. This is not an installer execution test:
 * real fresh-install / upgrade / uninstall verification still needs a Windows
 * VM or an isolated test account.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const installer = readFileSync(join(ROOT, 'installer', 'installer.nsh'), 'utf-8')
const packageJson = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8')) as {
  build?: {
    appId?: string
    productName?: string
    win?: { executableName?: string }
    nsis?: { guid?: string; deleteAppDataOnUninstall?: boolean }
  }
}
const mainEntry = readFileSync(join(ROOT, 'electron', 'app', 'index.ts'), 'utf-8')
const customInit = installer.slice(
  installer.indexOf('!macro customInit'),
  installer.indexOf('!macro customInstall')
)
const customInstall = installer.slice(
  installer.indexOf('!macro customInstall'),
  installer.indexOf('!macro customUnInstall')
)
const unknownBranch = customInstall.slice(
  customInstall.indexOf('$StudyNativePdfMenuPreference == "unknown"'),
  customInstall.indexOf('${ElseIf} $StudyNativePdfMenuPreference == "0"')
)

const nsisTemplates = join(ROOT, 'node_modules', 'app-builder-lib', 'templates', 'nsis')
const installerTemplate = readFileSync(join(nsisTemplates, 'installer.nsi'), 'utf-8')
const installSectionTemplate = readFileSync(join(nsisTemplates, 'installSection.nsh'), 'utf-8')
const uninstallerTemplate = readFileSync(join(nsisTemplates, 'uninstaller.nsh'), 'utf-8')

function indexOfOrFail(source: string, needle: string): number {
  const index = source.indexOf(needle)
  expect(index, `missing: ${needle}`).toBeGreaterThanOrEqual(0)
  return index
}

describe('application identity', () => {
  it('pins the StudyNative app identity and the installer GUID', () => {
    expect(packageJson.build?.appId).toBe('com.studynative.app')
    expect(packageJson.build?.productName).toBe('StudyNative')
    expect(packageJson.build?.win?.executableName).toBe('StudyNative')
    expect(packageJson.build?.nsis?.guid).toBe('5638921b-b2e7-5a41-b7a3-ab23656d2d88')
    expect(packageJson.build?.nsis?.deleteAppDataOnUninstall).toBe(false)
    expect(mainEntry).toContain(`app.setAppUserModelId('${packageJson.build?.appId}')`)
  })
})

describe('installer.nsh context-menu preference', () => {
  it('captures the preference before the old uninstaller runs', () => {
    expect(installer).toMatch(/!macro customInit/)
    for (const literal of [
      '$StudyNativePdfMenuPreference',
      'EnumRegKey $0 HKCU "Software" 0',
      'StrCpy $StudyNativePdfMenuPreference "unknown"',
      'ReadRegStr $StudyNativePdfMenuLabel HKCU "${STUDYNATIVE_PDF_MENU_KEY}" ""',
      `ReadRegStr $StudyNativePdfMenuCommand HKCU "\${STUDYNATIVE_PDF_MENU_KEY}\\command" ""`,
      '${OrIf} $StudyNativePdfMenuCommand != ""',
      'EnumRegKey $1 HKCU "Software\\Classes\\SystemFileAssociations\\.pdf\\shell" $0',
      'StrCmp $1 "StudyNativeReader"'
    ]) {
      expect(installer).toContain(literal)
    }
    // A fresh install and an upgrade from the previous identity both default
    // the new verb to enabled; the new key's absence is not an opt-out.
    expect(installer).not.toContain('$StudyNativeHadPreviousInstall')
    expect(customInit).toContain('StrCpy $StudyNativePdfMenuPreference "1"')
  })

  it('keeps the per-user verb scope and does not recreate a disabled entry', () => {
    expect(installer).toContain(
      'Software\\Classes\\SystemFileAssociations\\.pdf\\shell\\StudyNativeReader'
    )
    // The preference key is shared by the installer and the runtime manager.
    expect(installer).toContain('Software\\StudyNative\\Integrations')
    expect(installer).not.toMatch(/WriteReg(?:Str|DWORD|ExpandStr)\s+HKLM/i)
    expect(installer).not.toMatch(/SetRegView\s+64/i)
    expect(installer).toMatch(/\$StudyNativePdfMenuPreference == "0"/)
    expect(installer).toContain('DeleteRegKey HKCU "${STUDYNATIVE_PDF_MENU_KEY}"')
    expect(installer).toContain(
      'WriteRegStr HKCU "${STUDYNATIVE_INTEGRATIONS_KEY}" "${STUDYNATIVE_PDF_MENU_PREF}" "0"'
    )
  })

  it('records the preference before changing the verb in either branch', () => {
    const disabledPref = indexOfOrFail(
      customInstall,
      'WriteRegStr HKCU "${STUDYNATIVE_INTEGRATIONS_KEY}" "${STUDYNATIVE_PDF_MENU_PREF}" "0"'
    )
    const deleteVerb = indexOfOrFail(
      customInstall,
      'DeleteRegKey HKCU "${STUDYNATIVE_PDF_MENU_KEY}"'
    )
    const enabledPref = indexOfOrFail(
      customInstall,
      'WriteRegStr HKCU "${STUDYNATIVE_INTEGRATIONS_KEY}" "${STUDYNATIVE_PDF_MENU_PREF}" "1"'
    )
    const enabledBranch = customInstall.slice(enabledPref)

    expect(disabledPref).toBeLessThan(deleteVerb)
    expect(enabledBranch).toContain(
      'WriteRegStr HKCU "${STUDYNATIVE_PDF_MENU_KEY}" "" "$StudyNativePdfMenuLabel"'
    )
  })

  it('keeps explicit 0/1 stronger than the coarse hive probe', () => {
    const explicitZero = indexOfOrFail(customInit, '$StudyNativePdfMenuPreference == "0"')
    const explicitOne = indexOfOrFail(customInit, '$StudyNativePdfMenuPreference == "1"')
    const unreadable = indexOfOrFail(customInit, '$StudyNativeRegistryReadable == "0"')

    expect(explicitZero).toBeLessThan(unreadable)
    expect(explicitOne).toBeLessThan(unreadable)
  })

  it('recovers with the current command instead of restoring an unverified one', () => {
    expect(unknownBranch).toContain('$StudyNativePdfMenuCommand != ""')
    expect(unknownBranch).toContain(
      `WriteRegStr HKCU "\${STUDYNATIVE_PDF_MENU_KEY}\\command" "" '"$INSTDIR\\\${APP_EXECUTABLE_FILENAME}" "%1"'`
    )
    expect(unknownBranch).toContain(
      'WriteRegStr HKCU "${STUDYNATIVE_PDF_MENU_KEY}" "Icon" "$INSTDIR\\${APP_EXECUTABLE_FILENAME},0"'
    )
    expect(unknownBranch).not.toContain(
      `WriteRegStr HKCU "\${STUDYNATIVE_PDF_MENU_KEY}\\command" "" "$StudyNativePdfMenuCommand"`
    )
    expect(unknownBranch).not.toContain('STUDYNATIVE_INTEGRATIONS_KEY')
    expect(installer).not.toContain('$StudyNativePdfMenuIcon')
  })

  it('rewrites an enabled entry to the current install directory with %1', () => {
    expect(installer).toContain(
      `WriteRegStr HKCU "\${STUDYNATIVE_PDF_MENU_KEY}\\command" "" '"$INSTDIR\\\${APP_EXECUTABLE_FILENAME}" "%1"'`
    )
    expect(installer).toContain(
      'WriteRegStr HKCU "${STUDYNATIVE_INTEGRATIONS_KEY}" "${STUDYNATIVE_PDF_MENU_PREF}" "1"'
    )
  })

  it('clears the preference, verb and legacy COM key on uninstall', () => {
    const uninstall = installer.slice(installer.indexOf('!macro customUnInstall'))
    const clearPreference = indexOfOrFail(
      uninstall,
      'DeleteRegValue HKCU "${STUDYNATIVE_INTEGRATIONS_KEY}" "${STUDYNATIVE_PDF_MENU_PREF}"'
    )
    const deleteVerb = indexOfOrFail(uninstall, 'DeleteRegKey HKCU "${STUDYNATIVE_PDF_MENU_KEY}"')

    expect(clearPreference).toBeLessThan(deleteVerb)
    expect(installer).toContain(
      'DeleteRegKey HKCU "Software\\Classes\\CLSID\\{C7D9E4A1-5B2F-4C8D-9E1F-2A3B4C5D6E7F}"'
    )
  })
})

describe('electron-builder NSIS template order', () => {
  it('runs customInit after initMultiUser and before the old uninstaller', () => {
    const initMultiUser = indexOfOrFail(installerTemplate, '!insertmacro initMultiUser')
    const customInit = indexOfOrFail(installerTemplate, '!insertmacro customInit')
    const installSection = indexOfOrFail(installSectionTemplate, '!insertmacro customInstall')
    const uninstallOld = indexOfOrFail(
      installSectionTemplate,
      '!insertmacro uninstallOldVersion SHELL_CONTEXT'
    )

    expect(initMultiUser).toBeLessThan(customInit)
    expect(uninstallOld).toBeLessThan(installSection)
  })

  it('runs customUnInstall before the uninstaller removes the install registry keys', () => {
    const customUnInstall = indexOfOrFail(uninstallerTemplate, '!insertmacro customUnInstall')
    const deleteUninstallKey = indexOfOrFail(
      uninstallerTemplate,
      'DeleteRegKey SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}"'
    )

    expect(customUnInstall).toBeLessThan(deleteUninstallKey)
  })
})
