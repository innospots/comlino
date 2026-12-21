import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@pactor-app/ui/styles.css'
import '@pactor-app/blocks/styles.css'
import './styles.css'
import { loadRuntimeCookieNames } from '@comlino/ui-modules'
import { App } from './host/App.js'
import { applyStoredColorMode, applyStoredSkin, readStoredLocale } from './i18n/index.js'

// Apply persisted preferences before first paint to avoid a theme/language flash.
// No skin is loaded by default; a previously selected Pactor skin is restored on mount.
applyStoredColorMode()
const initialLocale = readStoredLocale()
if (initialLocale !== 'zh-CN') document.documentElement.lang = initialLocale
void applyStoredSkin().catch(() => undefined)

void loadRuntimeCookieNames().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
})
