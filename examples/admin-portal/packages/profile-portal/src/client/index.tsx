/**
 * Portal Pactor module entry. Browser-only: no `@comlino/*` imports, no Node
 * APIs. Each business feature owns its components, styles and messages.
 */
import { ContactCard, contactMessages } from './contact'
import { ProfileCard, preferenceMessages } from './preference'

export const extensions = {
  components: { ProfileCard, ContactCard },
  actions: {},
  messages: {
    'zh-CN': {
      ...preferenceMessages['zh-CN'],
      ...contactMessages['zh-CN']
    },
    'en-US': {
      ...preferenceMessages['en-US'],
      ...contactMessages['en-US']
    }
  }
}
