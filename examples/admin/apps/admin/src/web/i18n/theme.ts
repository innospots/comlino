/** Browser color mode controlled by Pactor's `data-pactor-theme` contract. */
export type ColorMode = 'light' | 'dark' | 'system'

const COLOR_MODE_STORAGE_KEY = 'pactor.color-mode'

/** Read the stored color mode; missing values fall back to system. */
export function readStoredColorMode(): ColorMode {
  if (typeof window === 'undefined') return 'system'
  try {
    const stored = window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)
    return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system'
  } catch {
    return 'system'
  }
}

/**
 * Apply a color mode through Pactor's theme contract.
 *
 * `light` / `dark` write `data-pactor-theme`; `system` removes it so the
 * stylesheet's prefers-color-scheme block takes over. Skins are swapped
 * separately through `@pactor-app/theme`.
 */
export function applyColorMode(mode: ColorMode): void {
  if (typeof document === 'undefined') return
  if (mode === 'system') document.documentElement.removeAttribute('data-pactor-theme')
  else document.documentElement.setAttribute('data-pactor-theme', mode)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, mode)
    } catch {
      // Storage can be unavailable in private browsing.
    }
    window.dispatchEvent(new CustomEvent('comlino:color-mode-change', { detail: mode }))
  }
}

/** Apply the persisted color mode before the first paint. */
export function applyStoredColorMode(): void {
  applyColorMode(readStoredColorMode())
}
