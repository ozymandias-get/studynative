import { Separator } from '@app/components/ui/separator'

import { ScrollShadow } from '@heroui/react'
import { type CSSProperties, type KeyboardEvent, memo, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'

import SettingsNavItem from '../shared/SettingsNavItem'
import { type SettingsSidebarSection, type SettingsTabId } from './settingsTabDefinitions'

interface SettingsModalSidebarProps {
  activeTab: SettingsTabId | null
  setActiveTab: (id: string) => void
  sidebarScrollRef: RefObject<HTMLDivElement | null>
  sidebarSections: SettingsSidebarSection[]
  isCompact: boolean
}

const SettingsModalSidebar = memo(function SettingsModalSidebar({
  activeTab,
  setActiveTab,
  sidebarScrollRef,
  sidebarSections,
  isCompact
}: SettingsModalSidebarProps) {
  const { t } = useTranslation()

  const handleNavKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { key } = event
    if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End') return
    const target = event.target instanceof Element ? event.target.closest('button') : null
    if (!target || !event.currentTarget.contains(target)) return
    const buttons = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled])')]
    if (buttons.length === 0) return
    const currentIndex = buttons.indexOf(target as HTMLElement)
    let nextIndex: number
    if (key === 'Home') nextIndex = 0
    else if (key === 'End') nextIndex = buttons.length - 1
    else {
      const delta = key === 'ArrowDown' ? 1 : -1
      nextIndex = (currentIndex + delta + buttons.length) % buttons.length
    }
    event.preventDefault()
    buttons[nextIndex]?.focus()
  }

  return (
    <aside
      className={`border-border/80 motion-normal @container relative flex shrink-0 flex-col border-e bg-[var(--background-secondary)] transition-[width] ${
        isCompact ? 'w-14' : 'w-60'
      }`}
    >
      <div
        className={`relative flex h-full min-h-0 flex-col ${isCompact ? 'p-1.5' : 'p-3 @min-[15rem]:p-4'}`}
      >
        {/* HeroUI owns the overflow measurement, the resize/mutation observers
            and the edge fade. The fade only exists while the nav can actually
            scroll; when the list shrinks to fit, the mask disappears with it. */}
        <ScrollShadow
          ref={sidebarScrollRef}
          className={`custom-scrollbar h-full overscroll-contain ${isCompact ? '' : 'pe-1'}`}
          size={32}
          style={{ '--scroll-shadow-scrollbar-size': '5px' } as CSSProperties}
        >
          <nav
            aria-label={t('settings_title')}
            onKeyDown={handleNavKeyDown}
            className={`flex flex-col ${isCompact ? 'gap-2' : 'gap-5'}`}
          >
            {sidebarSections.map((section, sectionIndex) => (
              <div key={section.id} className={`flex flex-col ${isCompact ? 'gap-1' : 'gap-1.5'}`}>
                {isCompact && sectionIndex > 0 && <Separator className="mx-auto my-0.5 w-6" />}
                {!isCompact && (
                  <div className="text-muted text-sn-10 tracking-sn-label px-2 leading-tight font-semibold uppercase select-none">
                    {section.label}
                  </div>
                )}

                <div className="flex flex-col gap-0.5">
                  {section.tabs.map((tab) => (
                    <SettingsNavItem
                      key={tab.id}
                      label={tab.label}
                      icon={tab.icon}
                      tabId={tab.id}
                      isActive={activeTab === tab.id}
                      onSelect={setActiveTab}
                      compact={isCompact}
                    />
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </ScrollShadow>
      </div>
    </aside>
  )
})

export default SettingsModalSidebar
