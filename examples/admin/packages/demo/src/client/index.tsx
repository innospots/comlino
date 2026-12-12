/** Demo Pactor module entry: pages plus the client components they render. */
import { DemoProjectBoard, DemoProjectDetail, demoProjectMessages } from './project/index.js'

export const extensions = {
  components: { DemoProjectBoard, DemoProjectDetail },
  actions: {},
  messages: demoProjectMessages
}
