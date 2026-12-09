import { defineCodes } from '@comlino/base'

/** Workspace note business status codes. */
export const NoteCodes = defineCodes('WORKSPACE_NOTE', {
  TITLE_REQUIRED: {
    httpStatus: 422,
    messageKey: 'workspace.note.titleRequired'
  },
  CONTENT_REQUIRED: {
    httpStatus: 422,
    messageKey: 'workspace.note.contentRequired'
  }
})
