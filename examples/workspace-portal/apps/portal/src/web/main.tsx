import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@pactor-app/ui/styles.css'
import './styles.css'
import { loadRuntimeCookieNames } from '@comlino/ui-modules'
import { App } from './host/App.js'

void loadRuntimeCookieNames().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
})
