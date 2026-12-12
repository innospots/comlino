import type { DemoProjectPage } from './demo-project-page.js'

/** Props accepted by the project board. */
export interface DemoProjectBoardProps {
  projects?: DemoProjectPage
  loading?: boolean
}
