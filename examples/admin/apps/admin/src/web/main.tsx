import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@pactor-app/ui/styles.css'
import '@pactor-app/blocks/styles.css'
import '@pactor-app/theme/skins/qing-hui.css'
import './styles.css'
import { App } from './host/App.js'
import { applyStoredColorMode, applyStoredSkin, DEFAULT_THEME, readStoredLocale } from './i18n/index.js'

// Apply persisted preferences before first paint to avoid a theme/language flash.
// The default skin CSS is imported statically; a stored skin is restored on mount.
applyStoredColorMode()
const initialLocale = readStoredLocale()
if (initialLocale !== 'zh-CN') document.documentElement.lang = initialLocale
void applyStoredSkin().catch(() => DEFAULT_THEME)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
