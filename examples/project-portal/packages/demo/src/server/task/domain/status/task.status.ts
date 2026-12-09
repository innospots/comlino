import { defineCodes } from '@comlino/base'

/** Project task business status codes. */
export const TaskCodes = defineCodes('PROJECT_TASK', {
  TITLE_REQUIRED: {
    httpStatus: 422,
    messageKey: 'project.task.titleRequired'
  },
  DETAIL_REQUIRED: {
    httpStatus: 422,
    messageKey: 'project.task.detailRequired'
  },
  INVALID_STATUS: {
    httpStatus: 422,
    messageKey: 'project.task.invalidStatus'
  }
})
