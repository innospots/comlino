/** Localised message reference; arguments are resolved by the i18n service. */
export interface I18nMessage {
  key: string
  args?: Readonly<Record<string, unknown>>
}

/** A user-authored value that must stay multilingual. */
export type I18nText = Record<string, string>

/** 请求使用的语言与时区。 */
export interface LocaleContext {
  locale: string
  timezone: string
}

/** 语言和时区解析后的结果。 */
export interface LocaleResolution {
  locale: string
  timezone: string
  fallback: boolean
}

const IANA_TIMEZONE_PATTERN = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/

/** Validate an IANA timezone, defaulting to UTC on missing input. */
export function validateTimezone(value: string | undefined, fallback = 'UTC'): string {
  if (!value) return fallback
  if (!IANA_TIMEZONE_PATTERN.test(value)) {
    throw new TypeError(`Invalid IANA timezone: ${value}`)
  }
  try {
    // Intl is the authority: the regex only rejects obviously unsafe values.
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(0)
    return value
  } catch {
    throw new TypeError(`Invalid IANA timezone: ${value}`)
  }
}

/**
 * Resolve the effective locale.
 *
 * Priority: explicitly supported request locale > user preference >
 * tenant default > Accept-Language > application default > framework default.
 */
export function resolveLocale(input: {
  supported: ReadonlyArray<string>
  requested?: ReadonlyArray<string | undefined>
  applicationDefault?: string
  frameworkDefault?: string
}): LocaleResolution {
  const supported = input.supported
  if (supported.length === 0) throw new TypeError('At least one supported locale is required')
  const defaultLocale =
    (input.applicationDefault && supported.includes(input.applicationDefault) && input.applicationDefault) ||
    (input.frameworkDefault && supported.includes(input.frameworkDefault) && input.frameworkDefault) ||
    supported[0]!

  const normalized = new Map(supported.map((locale) => [locale.toLowerCase(), locale]))
  for (const candidate of input.requested ?? []) {
    if (!candidate) continue
    const exact = normalized.get(candidate.toLowerCase())
    if (exact) return { locale: exact, timezone: 'UTC', fallback: false }
    // Language-only fallback: `zh` matches `zh-CN`.
    const base = candidate.split('-')[0]?.toLowerCase()
    if (!base) continue
    for (const [key, value] of normalized) {
      if (key.split('-')[0] === base) {
        return { locale: value, timezone: 'UTC', fallback: true }
      }
    }
  }
  return { locale: defaultLocale, timezone: 'UTC', fallback: true }
}

/** Parse an `Accept-Language` header into an ordered locale preference list. */
export function parseAcceptLanguage(header: string | undefined): string[] {
  if (!header) return []
  const entries: Array<{ locale: string; quality: number; index: number }> = []
  header.split(',').forEach((part, index) => {
    const [locale, ...params] = part.trim().split(';')
    if (!locale || locale === '*') return
    let quality = 1
    for (const param of params) {
      const [key, value] = param.trim().split('=')
      if (key === 'q') {
        const parsed = Number(value)
        quality = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 1) : 0
      }
    }
    entries.push({ locale, quality, index })
  })
  return entries
    .filter((entry) => entry.quality > 0)
    .sort((a, b) => b.quality - a.quality || a.index - b.index)
    .map((entry) => entry.locale)
}

/** Interpolate `{{name}}` placeholders in a translated string. */
export function interpolate(template: string, args: Readonly<Record<string, unknown>> = {}): string {
  return template.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (match, key: string) => {
    const value = key.split('.').reduce<unknown>((current, segment) => {
      if (current && typeof current === 'object' && segment in (current as Record<string, unknown>)) {
        return (current as Record<string, unknown>)[segment]
      }
      return undefined
    }, args)
    return value === undefined || value === null ? match : String(value)
  })
}
