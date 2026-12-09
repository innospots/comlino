/**
 * Portal Pactor module entry. Browser-only: no `@comlino/*` imports, no Node
 * APIs. The server half is compiled separately.
 */
import './styles.css'

import { ContactCard } from './components/ContactCard'
import { ProfileCard } from './components/ProfileCard'

export const extensions = {
  components: { ProfileCard, ContactCard },
  actions: {},
  messages: {
    'zh-CN': {
      'example.profile.page.preferences': '个人资料',
      'example.profile.page.contacts': '联系方式'
    },
    'en-US': {
      'example.profile.page.preferences': 'Preferences',
      'example.profile.page.contacts': 'Contact'
    }
  }
}
