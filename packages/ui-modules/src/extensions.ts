/**
 * Module extension merging for the browser runtime.
 *
 * A packed Pactor module exports a named `extensions` object from its client
 * entry:
 *
 * ```ts
 * export const extensions = { components: {...}, actions: {...}, messages: {...} }
 * ```
 *
 * This module merges those bundles into the three maps `SitemapApp` accepts.
 * It is deliberately runtime-free: no React, no Pactor imports, so it can be
 * used from any host and unit-tested without a DOM.
 */

/** Per-module client surface. */
export interface ModuleExtensionBundle {
  /** DSL component name -> component implementation. */
  components?: Record<string, unknown>
  /** DSL action name -> action handler. */
  actions?: Record<string, unknown>
  /** locale -> flat `key -> text` table (module i18n). */
  messages?: Record<string, Record<string, string>>
}

/** Merged result handed to `SitemapApp`. */
export interface MergedModuleExtensions {
  components: Record<string, unknown>
  actions: Record<string, unknown>
  messages: Record<string, Record<string, string>>
  /** Human-readable conflict reports, also forwarded to `onConflict`. */
  conflicts: string[]
}

/** Options for {@link mergeModuleExtensions}. */
export interface MergeOptions {
  /**
   * Conflict sink. Defaults to a `console.warn` so a silently shadowed
   * component is visible during development. Pass a no-op to silence.
   */
  onConflict?: (message: string) => void
}

function mergeRecord<T>(
  entries: ReadonlyArray<[moduleId: string, value: Record<string, T> | undefined]>,
  label: string,
  conflicts: string[],
  onConflict: (message: string) => void
): Record<string, T> {
  const merged: Record<string, T> = {}
  for (const [moduleId, value] of entries) {
    if (!value) continue
    for (const [key, item] of Object.entries(value)) {
      if (Object.prototype.hasOwnProperty.call(merged, key)) {
        // Last writer wins, matching assembly order, but never silently.
        const message = `[@comlino/ui-modules] ${label} "${key}" from module "${moduleId}" overrides an earlier registration`
        conflicts.push(message)
        onConflict(message)
      }
      merged[key] = item
    }
  }
  return merged
}

function mergeMessages(
  entries: ReadonlyArray<[moduleId: string, value: Record<string, Record<string, string>> | undefined]>,
  conflicts: string[],
  onConflict: (message: string) => void
): Record<string, Record<string, string>> {
  const merged: Record<string, Record<string, string>> = {}
  for (const [moduleId, table] of entries) {
    if (!table) continue
    for (const [locale, messages] of Object.entries(table)) {
      const target = (merged[locale] ??= {})
      for (const [key, text] of Object.entries(messages)) {
        if (Object.prototype.hasOwnProperty.call(target, key)) {
          const message = `[@comlino/ui-modules] message "${locale}:${key}" from module "${moduleId}" overrides an earlier value`
          conflicts.push(message)
          onConflict(message)
        }
        target[key] = text
      }
    }
  }
  return merged
}

/**
 * Merge every module's client surface into one set of maps.
 *
 * Modules are merged in the given order, so the last module wins on conflicts.
 * Deterministic ordering is the caller's responsibility (the Vite plugin sorts
 * by module id) so builds are reproducible.
 */
export function mergeModuleExtensions(
  extensions: Record<string, ModuleExtensionBundle>,
  options: MergeOptions = {}
): MergedModuleExtensions {
  const onConflict =
    options.onConflict ?? ((message: string) => console.warn(message))
  const conflicts: string[] = []
  const entries = Object.entries(extensions)
  return {
    components: mergeRecord(
      entries.map(([id, bundle]) => [id, bundle.components] as [string, Record<string, unknown> | undefined]),
      'component',
      conflicts,
      onConflict
    ),
    actions: mergeRecord(
      entries.map(([id, bundle]) => [id, bundle.actions] as [string, Record<string, unknown> | undefined]),
      'action',
      conflicts,
      onConflict
    ),
    messages: mergeMessages(
      entries.map(([id, bundle]) => [id, bundle.messages] as [string, Record<string, Record<string, string>> | undefined]),
      conflicts,
      onConflict
    ),
    conflicts
  }
}
