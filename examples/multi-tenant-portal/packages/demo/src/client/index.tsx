import {
  clientMessages,
  InvitationAcceptBoard,
  TenantProductBoard,
  TenantSelectorBoard
} from './tenant/index.js'

export const extensions = {
  components: { TenantSelectorBoard, TenantProductBoard, InvitationAcceptBoard },
  actions: {},
  messages: clientMessages
}
