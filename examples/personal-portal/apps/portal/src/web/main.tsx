import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@pactor-app/ui/styles.css'
// Shell baseline: establishes the height chain Pactor's Layout/Sider/Content
// need, plus the loading/error states.
import './styles.css'
import { App } from './frontend/App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
