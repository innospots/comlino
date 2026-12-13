import React, { useEffect, useState } from 'react'
import { Card, Segmented, useOptionalRenderer } from '@pactor-app/ui'
import {
  applyColorMode,
  applyDefaultSkin,
  applyLocale,
  applySkin,
  DEFAULT_SKIN,
  isHostLocale,
  isSkinSelection,
  readStoredColorMode,
  readStoredLocale,
  readStoredSkin,
  SUPPORTED_LOCALES,
  subscribeSkin,
  THEMES,
  themeText,
  type ColorMode,
  type HostLocale,
  type SkinSelection
} from '../i18n/index.js'

const COLOR_MODES: ReadonlyArray<{ value: ColorMode; labelKey: string; fallback: string }> = [
  { value: 'light', labelKey: 'example.admin.appearance.theme.light', fallback: '浅色' },
  { value: 'dark', labelKey: 'example.admin.appearance.theme.dark', fallback: '深色' },
  { value: 'system', labelKey: 'example.admin.appearance.theme.system', fallback: '跟随系统' }
]

function isColorMode(value: unknown): value is ColorMode {
  return value === 'light' || value === 'dark' || value === 'system'
}

/**
 * Appearance settings page component.
 *
 * Three independent preferences:
 * - color mode writes Pactor's `data-pactor-theme` attribute;
 * - skin uses `@pactor-app/theme` (`applyTheme`, `data-pactor-skin`, pactor.theme);
 * - language updates the host SitemapApp locale and rebuilds page runtimes.
 *
 * Uses Pactor `Card`/`Segmented` spacing so settings align with regular DSL pages.
 */
export function AppearanceSettings() {
  const renderer = useOptionalRenderer()
  const contextLocale = renderer?.context.locale
  const [locale, setLocale] = useState<HostLocale>(() =>
    isHostLocale(contextLocale) ? contextLocale : readStoredLocale()
  )
  const [colorMode, setColorMode] = useState<ColorMode>(() => readStoredColorMode())
  const [skin, setSkin] = useState<SkinSelection>(() => readStoredSkin())

  useEffect(() => {
    const onColorMode = (event: Event) => {
      const next = (event as CustomEvent<unknown>).detail
      if (isColorMode(next)) setColorMode(next)
    }
    window.addEventListener('comlino:color-mode-change', onColorMode)
    const unsubscribe = subscribeSkin((theme) => {
      if (isSkinSelection(theme)) setSkin(theme)
    })
    return () => {
      window.removeEventListener('comlino:color-mode-change', onColorMode)
      unsubscribe()
    }
  }, [])

  const translate = (key: string, fallback: string, params?: Record<string, unknown>): string => {
    const value = renderer?.context.i18n.t(key, params)
    return value !== undefined && value !== '' && value !== key ? value : fallback
  }

  const colorModeEntry = COLOR_MODES.find((entry) => entry.value === colorMode)
  const colorModeLabel = colorModeEntry
    ? translate(colorModeEntry.labelKey, colorModeEntry.fallback)
    : colorMode
  const skinEntry = skin === DEFAULT_SKIN ? undefined : THEMES.find((theme) => theme.name === skin)
  const skinLabel =
    skin === DEFAULT_SKIN
      ? translate('example.admin.appearance.skin.default', '默认主题')
      : skinEntry
        ? themeText(skinEntry, locale).label
        : skin
  const languageLabel =
    locale === 'zh-CN'
      ? translate('example.admin.appearance.language.zh', '简体中文')
      : translate('example.admin.appearance.language.en', 'English')

  return (
    <div className="appearance-settings">
      <Card
        title={translate('example.admin.appearance.theme.title', '外观模式')}
        contentClassName="flex flex-col gap-(--flex-gap)"
      >
        <p className="appearance-settings__description">
          {translate(
            'example.admin.appearance.theme.description',
            '明暗模式写入 data-pactor-theme；system 交给 prefers-color-scheme。'
          )}
        </p>
        <Segmented
          aria-label={translate('example.admin.appearance.theme.title', '外观模式')}
          value={colorMode}
          options={COLOR_MODES.map((entry) => ({
            value: entry.value,
            label: translate(entry.labelKey, entry.fallback)
          }))}
          onChange={(value) => {
            if (!isColorMode(value)) return
            setColorMode(value)
            applyColorMode(value)
          }}
        />
      </Card>

      <Card
        title={translate('example.admin.appearance.skin.title', '主题皮肤')}
        contentClassName="flex flex-col gap-(--flex-gap)"
      >
        <p className="appearance-settings__description">
          {translate(
            'example.admin.appearance.skin.description',
            '使用 @pactor-app/theme 的预置皮肤，切换后写入 data-pactor-skin 并持久化到 pactor.theme。'
          )}
        </p>
        <div
          className="theme-skin-grid"
          role="radiogroup"
          aria-label={translate('example.admin.appearance.skin.title', '主题皮肤')}
        >
          <button
            type="button"
            role="radio"
            aria-checked={skin === DEFAULT_SKIN}
            className={`theme-skin${skin === DEFAULT_SKIN ? ' theme-skin--selected' : ''}`}
            onClick={() => {
              setSkin(DEFAULT_SKIN)
              applyDefaultSkin()
            }}
          >
            <span className="theme-skin__swatch theme-skin__swatch--default" />
            <span className="theme-skin__text">
              <span className="theme-skin__label">
                {translate('example.admin.appearance.skin.default', '默认主题')}
              </span>
              <span className="theme-skin__family">
                {translate('example.admin.appearance.skin.defaultFamily', 'Pactor 基础主题')}
              </span>
            </span>
          </button>
          {THEMES.map((theme) => {
            const text = themeText(theme, locale)
            const selected = theme.name === skin
            return (
              <button
                key={theme.name}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`theme-skin${selected ? ' theme-skin--selected' : ''}`}
                onClick={() => {
                  setSkin(theme.name)
                  void applySkin(theme.name)
                }}
              >
                <span className="theme-skin__swatch" style={{ backgroundColor: theme.color }} />
                <span className="theme-skin__text">
                  <span className="theme-skin__label">{text.label}</span>
                  <span className="theme-skin__family">{text.family}</span>
                </span>
              </button>
            )
          })}
        </div>
      </Card>

      <Card
        title={translate('example.admin.appearance.language.title', '语言')}
        contentClassName="flex flex-col gap-(--flex-gap)"
      >
        <p className="appearance-settings__description">
          {translate(
            'example.admin.appearance.language.description',
            '切换后页面运行时和模块文案会按新语言重建。'
          )}
        </p>
        <Segmented
          aria-label={translate('example.admin.appearance.language.title', '语言')}
          value={locale}
          options={SUPPORTED_LOCALES.map((entry) => ({
            value: entry.value,
            label:
              entry.value === 'zh-CN'
                ? translate('example.admin.appearance.language.zh', '简体中文')
                : translate('example.admin.appearance.language.en', 'English')
          }))}
          onChange={(value) => {
            if (!isHostLocale(value)) return
            setLocale(value)
            applyLocale(value)
          }}
        />
      </Card>

      <p className="appearance-settings__hint">
        {translate(
          'example.admin.appearance.current',
          `当前：${colorModeLabel} / ${skinLabel} / ${languageLabel}`,
          { mode: colorModeLabel, skin: skinLabel, language: languageLabel }
        )}
      </p>
      <p className="appearance-settings__note">
        {translate(
          'example.admin.appearance.note',
          '菜单标题和页面元数据仍是 sitemap/DSL 字面量；页面中的 t(...) 表达式和模块 messages 会随语言切换。'
        )}
      </p>
    </div>
  )
}
