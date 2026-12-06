/**
 * Message catalog and locale resolution service.
 *
 * Fallback order: requested supported locale -> language -> application default ->
 * framework default. Missing keys are recorded, never silently blank.
 */
import { Service } from 'cordis'
import type { Context } from 'cordis'
import {
  interpolate,
  parseAcceptLanguage,
  resolveLocale,
  validateTimezone,
  type I18nMessage,
  type LocaleResolution,
  type StatusCode
} from '@comlino/base'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Flat dot-separated message catalog for one locale. */
export type MessageCatalog = Record<string, string>

/** I18n service options. */
export interface I18nOptions {
  defaultLocale: string
  supportedLocales?: string[]
  frameworkDefault?: string
  /** Application timezone used when a request does not provide one. */
  timezone?: string
  /** When false, registering a key twice in the same locale throws. */
  allowOverwrite?: boolean
}

/** Flatten nested resource objects into dot-separated keys. */
export function flattenMessages(input: Record<string, unknown>, prefix = ''): MessageCatalog {
  const result: MessageCatalog = {}
  for (const [key, value] of Object.entries(input)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenMessages(value as Record<string, unknown>, path))
    } else if (typeof value === 'string') {
      result[path] = value
    } else if (value !== undefined && value !== null) {
      result[path] = String(value)
    }
  }
  return result
}

/**
 * Message registry with deterministic fallback and conflict detection.
 * Technical logs stay non-localised; this service is for user-facing text.
 */
export class I18nService extends Service {
  static provide = 'i18n'
  private readonly catalogs = new Map<string, Map<string, string>>()
  private readonly supported: string[]
  private readonly defaultLocale: string
  private readonly frameworkDefault: string
  private readonly timezone: string
  private readonly allowOverwrite: boolean
  private readonly missing = new Set<string>()

  constructor(ctx: Context, options: I18nOptions) {
    super(ctx, 'i18n')
    this.defaultLocale = options.defaultLocale
    this.supported = options.supportedLocales ?? [options.defaultLocale]
    if (!this.supported.includes(this.defaultLocale)) this.supported.unshift(this.defaultLocale)
    this.frameworkDefault = options.frameworkDefault ?? 'en-US'
    this.timezone = validateTimezone(options.timezone)
    this.allowOverwrite = options.allowOverwrite ?? false
    for (const locale of new Set([...this.supported, this.frameworkDefault])) {
      this.catalogs.set(locale, new Map())
    }
  }

  /** Register messages for a locale; conflicts are rejected by default. */
  addMessages(locale: string, messages: MessageCatalog, source = 'unknown'): void {
    const catalog = this.catalogs.get(locale) ?? new Map<string, string>()
    for (const [key, value] of Object.entries(messages)) {
      if (!this.allowOverwrite && catalog.has(key)) {
        throw new Error(`Duplicate i18n message ${key} for ${locale} (source: ${source})`)
      }
      catalog.set(key, value)
    }
    this.catalogs.set(locale, catalog)
    if (!this.supported.includes(locale)) this.supported.push(locale)
  }

  /** Load `resources/i18n/<locale>.json` from a plugin directory. */
  async loadDirectory(directory: string, source = directory): Promise<void> {
    let files: string[]
    try {
      files = await readdir(directory)
    } catch {
      return
    }
    for (const file of files.filter((name) => name.endsWith('.json')).sort()) {
      const locale = file.slice(0, -'.json'.length)
      const text = await readFile(join(directory, file), 'utf8')
      const parsed = JSON.parse(text) as Record<string, unknown>
      this.addMessages(locale, flattenMessages(parsed), `${source}/${file}`)
    }
  }

  has(key: string, locale = this.defaultLocale): boolean {
    return this.catalogs.get(locale)?.has(key) ?? false
  }

  /** Resolve the effective locale for a request. */
  resolveLocale(input: {
    requested?: ReadonlyArray<string | undefined>
    acceptLanguage?: string
    tenantDefault?: string
  }): LocaleResolution {
    const preferred = [
      ...(input.requested ?? []),
      ...parseAcceptLanguage(input.acceptLanguage),
      input.tenantDefault,
      this.defaultLocale
    ]
    const resolution = resolveLocale({
      supported: this.supported,
      requested: preferred,
      applicationDefault: this.defaultLocale,
      frameworkDefault: this.frameworkDefault
    })
    return { ...resolution, timezone: this.timezone }
  }

  /**
   * Translate a key with fallback: locale -> language -> app default ->
   * framework default. Missing keys are recorded, never silently blank.
   */
  translate(key: string, args: Readonly<Record<string, unknown>> = {}, locale?: string, timezone = this.timezone): string {
    const candidates = this.candidateLocales(locale)
    for (const candidate of candidates) {
      const value = this.catalogs.get(candidate)?.get(key)
      if (value !== undefined) return interpolate(value, { ...args, timezone })
    }
    this.missing.add(key)
    return key
  }

  /** Translate a status code using its stable message key. */
  translateStatus(status: StatusCode, locale?: string, args: Readonly<Record<string, unknown>> = {}): string {
    return this.translate(status.messageKey, args, locale)
  }

  /** Translate an `I18nMessage` reference. */
  translateMessage(message: I18nMessage, locale?: string): string {
    return this.translate(message.key, message.args, locale)
  }

  missingKeys(): string[] {
    return [...this.missing].sort()
  }

  get locales(): ReadonlyArray<string> {
    return [...this.supported]
  }

  get default(): string {
    return this.defaultLocale
  }

  /** Check that every status message key exists in the default locale. */
  checkStatusMessages(statuses: ReadonlyArray<StatusCode>): string[] {
    return statuses.map((status) => status.messageKey).filter((key) => !this.has(key, this.defaultLocale))
  }

  private candidateLocales(locale?: string): string[] {
    const result: string[] = []
    const push = (value: string | undefined) => {
      if (!value) return
      if (!result.includes(value)) result.push(value)
    }
    push(locale)
    if (locale?.includes('-')) push(locale.split('-')[0])
    push(this.defaultLocale)
    if (this.defaultLocale.includes('-')) push(this.defaultLocale.split('-')[0])
    push(this.frameworkDefault)
    return result
  }
}

export * from './defaults.js'
