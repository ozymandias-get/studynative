import AppEffects from '@app/effects/AppEffects'
import { useLanguageInit } from '@shared/stores/languageStore'
import { TooltipProvider } from '@shared/ui/components/primitives'

import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { AiProvider } from './ai-context'
import AppToolProvider from './AppToolContext'
import { queryClient } from './queryClient'
import UpdateProvider from './UpdateContext'

function AppProviders({ children }: { children: ReactNode }) {
  useLanguageInit()

  return (
    <QueryClientProvider client={queryClient}>
      <UpdateProvider>
        <AppEffects />
        <AiProvider>
          <AppToolProvider>
            {/* Every animation in the app is CSS keyframes/transitions now, so the
                global `prefers-reduced-motion` rule in `_animations.css` is the
                single place that collapses them. */}
            <TooltipProvider>{children}</TooltipProvider>
          </AppToolProvider>
        </AiProvider>
      </UpdateProvider>
    </QueryClientProvider>
  )
}

export default AppProviders
