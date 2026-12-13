/** App-shell locale identifiers and flat message tables. */
export type HostLocale = 'zh-CN' | 'en-US'

export const DEFAULT_LOCALE: HostLocale = 'zh-CN'

export const SUPPORTED_LOCALES: ReadonlyArray<{ value: HostLocale; label: string }> = [
  { value: 'zh-CN', label: '中文' },
  { value: 'en-US', label: 'English' }
]

/** Host-owned messages merged with Pactor module messages before SitemapApp. */
export const hostMessages: Record<HostLocale, Record<string, string>> = {
  'zh-CN': {
    'example.admin.appearance.title': '外观与主题',
    'example.admin.appearance.description': '主题与语言只影响当前浏览器，偏好保存在本地。',
    'example.admin.appearance.theme.title': '主题',
    'example.admin.appearance.theme.description': '使用 Pactor 的 data-pactor-theme 令牌切换明暗主题。',
    'example.admin.appearance.theme.light': '浅色',
    'example.admin.appearance.theme.dark': '深色',
    'example.admin.appearance.theme.system': '跟随系统',
    'example.admin.appearance.skin.title': '主题皮肤',
    'example.admin.appearance.skin.description':
      '默认主题不加载皮肤；选择预置皮肤后写入 data-pactor-skin 并持久化到 pactor.theme。',
    'example.admin.appearance.skin.default': '默认主题',
    'example.admin.appearance.skin.defaultFamily': 'Pactor 基础主题',
    'example.admin.appearance.language.title': '语言',
    'example.admin.appearance.language.description': '切换后页面运行时和模块文案会按新语言重建。',
    'example.admin.appearance.language.zh': '简体中文',
    'example.admin.appearance.language.en': 'English',
    'example.admin.appearance.current': '当前：{{mode}} / {{skin}} / {{language}}',
    'example.admin.appearance.note':
      '菜单标题和页面元数据仍是 sitemap/DSL 字面量；页面中的 t(...) 表达式和模块 messages 会随语言切换。'
  },
  'en-US': {
    'example.admin.appearance.title': 'Appearance',
    'example.admin.appearance.description': 'Theme and language are browser-local and stored on this device.',
    'example.admin.appearance.theme.title': 'Theme',
    'example.admin.appearance.theme.description': 'Switches light and dark through Pactor data-pactor-theme tokens.',
    'example.admin.appearance.theme.light': 'Light',
    'example.admin.appearance.theme.dark': 'Dark',
    'example.admin.appearance.theme.system': 'System',
    'example.admin.appearance.skin.title': 'Theme skin',
    'example.admin.appearance.skin.description':
      'The default option loads no skin; selecting a preset writes data-pactor-skin and persists to pactor.theme.',
    'example.admin.appearance.skin.default': 'Default theme',
    'example.admin.appearance.skin.defaultFamily': 'Pactor base theme',
    'example.admin.appearance.language.title': 'Language',
    'example.admin.appearance.language.description': 'The page runtime and module messages rebuild for the selected language.',
    'example.admin.appearance.language.zh': '简体中文',
    'example.admin.appearance.language.en': 'English',
    'example.admin.appearance.current': 'Current: {{mode}} / {{skin}} / {{language}}',
    'example.admin.appearance.note':
      'Menu titles and page metadata remain sitemap/DSL literals; t(...) expressions and module messages follow the selected language.'
  }
}
