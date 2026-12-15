import { noteMessages, WorkspaceNoteBoard } from './note/index.js'
import {
  WorkspaceAdminBoard,
  WorkspaceCardList,
  WorkspaceDetail,
  WorkspaceReportBoard,
  WorkspaceUsers
} from './workspace/index.js'

export const extensions = {
  components: {
    WorkspaceAdminBoard,
    WorkspaceCardList,
    WorkspaceDetail,
    WorkspaceReportBoard,
    WorkspaceUsers,
    WorkspaceNoteBoard
  },
  actions: {},
  messages: noteMessages
}
