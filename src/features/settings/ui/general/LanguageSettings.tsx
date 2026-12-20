import { useLanguage } from '@app/providers'
import { SettingsRowIcon, SettingsSection } from '@shared/ui/components/primitives'
import { LanguageFlag, LanguageIcon } from '@ui/components/Icons'

import { Radio, RadioGroup } from '@heroui/react'
import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * Language picker of the General tab. The HeroUI RadioGroup, the supported
 * catalogue and the immediate `setLanguage` call are unchanged from the old
 * standalone Language tab; only its intro wrapper moved to GeneralTab.
 */
const normalizeLanguageCode = (value: string | undefined) =>
  (value ?? '').trim().toLowerCase().split(/[-_]/)[0]

const LanguageSettings = memo(() => {
  const { t, i18n } = useTranslation()
  const rawLanguage = i18n.language
  const language = normalizeLanguageCode(rawLanguage)
  const setLanguage = useLanguage((s) => s.setLanguage)
  const languages = useLanguage((s) => s.languages)
  const languageList = useMemo(() => Object.values(languages), [languages])
  const currentLanguage = languages[language] ?? languages[rawLanguage]

  return (
    <SettingsSection icon={<LanguageIcon className="h-4 w-4" />} title={t('language')}>
      <RadioGroup
        value={currentLanguage ? language : ''}
        onChange={setLanguage}
        aria-label={t('language')}
        className="flex flex-col gap-2"
      >
        {languageList.map((lang) => (
          <Radio
            key={lang.code}
            value={lang.code}
            className="group motion-normal ease-standard border-border not-data-[selected]:hover:bg-surface-secondary data-[selected]:border-accent/60 data-[selected]:bg-surface-secondary focus-visible:ring-focus flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3.5 text-start transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            <Radio.Content className="flex w-full items-center gap-3">
              <Radio.Control>
                <Radio.Indicator />
              </Radio.Control>

              <SettingsRowIcon>
                <span className="flex h-5 w-7 shrink-0 items-center justify-center overflow-hidden rounded-[3px]">
                  <LanguageFlag code={lang.code} />
                </span>
              </SettingsRowIcon>

              <div className="min-w-0 flex-1">
                <span className="text-foreground text-sn-13 block truncate font-semibold">
                  {lang.nativeName}
                </span>
                <span className="text-muted text-sn-12 mt-0.5 block truncate">{lang.name}</span>
              </div>
            </Radio.Content>
          </Radio>
        ))}
      </RadioGroup>

      <div className="border-border border-t pt-4">
        <p className="text-muted text-sn-12">
          {t('current_language')}:{' '}
          <span className="text-foreground font-semibold">
            {currentLanguage?.nativeName || language}
          </span>
        </p>
      </div>
    </SettingsSection>
  )
})

LanguageSettings.displayName = 'LanguageSettings'

export default LanguageSettings
