import { noteMessages, WorkspaceNoteBoard } from './note/index.js'
import { WorkspaceCardList, WorkspaceDetail, WorkspaceUsers } from './workspace/index.js'

export const extensions = {
  components: { WorkspaceNoteBoard, WorkspaceCardList, WorkspaceDetail, WorkspaceUsers },
  actions: {},
  messages: noteMessages
}
