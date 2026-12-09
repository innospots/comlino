import type { ContactModel } from '@example/profile-core'
import type { ContactVo } from '../domain/vo/contact.vo.js'

export function toContactVo(model: ContactModel): ContactVo {
  return {
    email: model.email,
    phone: model.phone,
    website: model.website
  }
}
