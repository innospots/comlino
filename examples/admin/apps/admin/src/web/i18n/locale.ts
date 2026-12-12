import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type HostLocale } from './messages.js'

const LOCALE_STORAGE_KEY = 'pactor.locale'

/** Narrow an arbitrary string to a supported host locale. */
export function isHostLocale(value: unknown): value is HostLocale {
  return SUPPORTED_LOCALES.some((entry) => entry.value === value)
}

/** Read the persisted locale; invalid or missing values fall back to zh-CN. */
export function readStoredLocale(): HostLocale {
  if (typeof window === 'undefined') return DEFAULT_LOCALE
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY)
    return isHostLocale(stored) ? stored : DEFAULT_LOCALE
  } catch {
    return DEFAULT_LOCALE
  }
}

/** Persist, apply and announce a locale change to the SitemapApp host. */
export function applyLocale(locale: HostLocale): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
    } catch {
      // Storage can be unavailable in private browsing; the current session still works.
    }
  }
  if (typeof document !== 'undefined') document.documentElement.lang = locale
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('comlino:locale-change', { detail: locale }))
  }
}

/**
 * Merge flat locale tables without dropping module messages.
 *
 * Later tables win on duplicate keys, so host overrides are intentional.
 */
export function mergeMessages(
  ...tables: ReadonlyArray<Record<string, Record<string, string>> | undefined>
): Record<string, Record<string, string>> {
  const merged: Record<string, Record<string, string>> = {}
  for (const table of tables) {
    if (table === undefined) continue
    for (const [locale, messages] of Object.entries(table)) {
      merged[locale] = { ...(merged[locale] ?? {}), ...messages }
    }
  }
  return merged
}
