import type { DemoProjectDetail } from './demo-project-detail.js'

/** Props accepted by the project detail panel. */
export interface DemoProjectDetailProps {
  project?: DemoProjectDetail
  loading?: boolean
}
