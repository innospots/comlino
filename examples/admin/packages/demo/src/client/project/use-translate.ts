import { useOptionalRenderer } from '@pactor-app/ui'

/**
 * Translate a module message key with a literal fallback.
 *
 * Custom components are rendered inside the Pactor page runtime, so the runtime
 * i18n context is the same one SitemapApp drives from the host locale.
 */
export function useTranslate(): (key: string, fallback: string) => string {
  const renderer = useOptionalRenderer()
  return (key, fallback) => {
    const value = renderer?.context.i18n.t(key)
    return value !== undefined && value !== '' && value !== key ? value : fallback
  }
}
