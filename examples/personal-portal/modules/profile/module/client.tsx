/**
 * Module frontend entry (bundled by `pactor module build`).
 *
 * This is the **only** frontend surface of the module: it must not import
 * `@comlino/*` or any Node API, because the produced `dist-module/client/index.js`
 * runs in the browser. Backend capability lives in the server-side half of this
 * same project (`src/server.ts` + `src/backend/`), compiled separately into
 * `dist/` and loaded by the extension runtime, so backend dependencies never
 * reach this bundle.
 */
import '../src/frontend/styles.css'

import { ProfileCard } from '../src/frontend/ProfileCard'

export const extensions = {
  components: { ProfileCard },
  actions: {},
  messages: {
    'zh-CN': { 'profile.page.title': '个人资料' },
    'en-US': { 'profile.page.title': 'Profile' }
  }
}
