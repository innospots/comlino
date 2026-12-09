import './styles.css'

import { WorkspaceNoteBoard } from './components/WorkspaceNoteBoard'

export const extensions = {
  components: { WorkspaceNoteBoard },
  actions: {},
  messages: {
    'zh-CN': { 'example.workspace.demo.page.notes': '工作空间笔记' },
    'en-US': { 'example.workspace.demo.page.notes': 'Workspace notes' }
  }
}
