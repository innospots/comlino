/**
 * Pactor skin integration.
 *
 * `@pactor-app/theme` owns the 14 installable skins, persists the selected skin
 * in `localStorage['pactor.theme']`, and writes `data-pactor-skin` on the
 * document. Dark mode remains the host's `data-pactor-theme` decision.
 */
import {
  applyTheme,
  DEFAULT_THEME,
  readStoredTheme,
  subscribeTheme,
  THEMES,
  themeText,
  type ThemeDefinition,
  type ThemeName
} from '@pactor-app/theme'

export { DEFAULT_THEME, THEMES, themeText, type ThemeDefinition, type ThemeName }

/** Read the persisted skin, falling back to the package default. */
export function readStoredSkin(): ThemeName {
  const stored = readStoredTheme()
  return typeof stored === 'string' && THEMES.some((theme) => theme.name === stored)
    ? (stored as ThemeName)
    : DEFAULT_THEME
}

/** Apply a skin through the Pactor theme runtime (loads its CSS chunk on demand). */
export async function applySkin(name: string): Promise<ThemeName> {
  return applyTheme(name)
}

/** Restore the persisted skin on startup. */
export async function applyStoredSkin(): Promise<ThemeName> {
  return applySkin(readStoredSkin())
}

/** Subscribe to Pactor skin changes, including cross-tab storage updates. */
export function subscribeSkin(listener: (theme: string) => void): () => void {
  return subscribeTheme((theme) => listener(theme))
}
