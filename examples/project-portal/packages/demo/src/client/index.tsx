import './styles.css'

import { ProjectTaskBoard } from './components/ProjectTaskBoard'

export const extensions = {
  components: { ProjectTaskBoard },
  actions: {},
  messages: {
    'zh-CN': { 'example.project.demo.page.tasks': '项目任务' },
    'en-US': { 'example.project.demo.page.tasks': 'Project tasks' }
  }
}
