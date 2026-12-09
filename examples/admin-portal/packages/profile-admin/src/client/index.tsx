/** Admin Pactor module entry. */
import './styles.css'

import { AdminPreferenceTable } from './components/AdminPreferenceTable'

export const extensions = {
  components: { AdminPreferenceTable },
  actions: {},
  messages: {
    'zh-CN': { 'example.profile.page.adminPreferences': '用户资料' },
    'en-US': { 'example.profile.page.adminPreferences': 'User preferences' }
  }
}
