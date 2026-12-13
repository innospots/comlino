/**
 * Pactor skin integration.
 *
 * `@pactor-app/theme` owns the installable skins, persists the selected skin in
 * `localStorage['pactor.theme']`, and writes `data-pactor-skin` on the document.
 * The extra `default` choice means "no skin": Pactor's base UI tokens are used and
 * no theme style/attributes remain.
 */
import {
  applyTheme,
  CHART_SKIN_EVENT,
  readStoredTheme,
  subscribeTheme,
  THEME_ATTR,
  THEME_EVENT,
  THEME_REQUESTED_ATTR,
  THEME_STORAGE_KEY,
  THEME_STYLE_ATTR,
  THEMES,
  themeText,
  type ThemeDefinition,
  type ThemeName
} from '@pactor-app/theme'

export { THEMES, themeText, type ThemeDefinition, type ThemeName }

/** Selection value for the built-in Pactor theme (no skin). */
export const DEFAULT_SKIN = 'default' as const
export type SkinSelection = ThemeName | typeof DEFAULT_SKIN

function isBuiltInTheme(value: unknown): value is ThemeName {
  return typeof value === 'string' && THEMES.some((theme) => theme.name === value)
}

/** Whether a value is a selectable skin (a Pactor skin or the no-skin default). */
export function isSkinSelection(value: unknown): value is SkinSelection {
  return value === DEFAULT_SKIN || isBuiltInTheme(value)
}

/** Read the persisted skin; missing or removed means the no-skin default. */
export function readStoredSkin(): SkinSelection {
  const stored = readStoredTheme()
  return isBuiltInTheme(stored) ? stored : DEFAULT_SKIN
}

/** Apply a skin through the Pactor theme runtime (loads its CSS chunk on demand). */
export async function applySkin(name: string): Promise<ThemeName> {
  return applyTheme(name)
}

/** Remove the active skin and return to Pactor's base theme tokens. */
export function applyDefaultSkin(): void {
  if (typeof document !== 'undefined') {
    for (const style of document.querySelectorAll(`style[${THEME_STYLE_ATTR}]`)) style.remove()
    document.documentElement.removeAttribute(THEME_ATTR)
    document.documentElement.removeAttribute(THEME_REQUESTED_ATTR)
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(THEME_STORAGE_KEY)
    } catch {
      // Storage can be unavailable in private browsing.
    }
    const detail = { theme: DEFAULT_SKIN, source: 'apply' as const }
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail }))
    window.dispatchEvent(new CustomEvent(CHART_SKIN_EVENT, { detail }))
  }
}

/** Restore the persisted skin on startup; no skin is a deliberate no-op. */
export async function applyStoredSkin(): Promise<SkinSelection> {
  const stored = readStoredSkin()
  if (stored === DEFAULT_SKIN) return DEFAULT_SKIN
  return applySkin(stored)
}

/** Subscribe to Pactor skin changes, including cross-tab storage updates. */
export function subscribeSkin(listener: (theme: string) => void): () => void {
  return subscribeTheme((theme) => listener(theme))
}
