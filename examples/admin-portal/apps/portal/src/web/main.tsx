import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@pactor-app/ui/styles.css'
import '@pactor-app/blocks/styles.css'
// Shell baseline: establishes the height chain Pactor's Layout/Sider/Content
// need, plus the loading/error states.
import './styles.css'
import { loadRuntimeCookieNames } from '@comlino/ui-modules'
import { App } from './host/App'

void loadRuntimeCookieNames().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
})
