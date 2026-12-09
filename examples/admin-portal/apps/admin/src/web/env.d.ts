/// <reference types="vite/client" />

declare module 'virtual:comlino-modules' {
  import type { ModuleExtensionBundle } from '@comlino/ui-modules'

  export const moduleExtensions: Record<string, ModuleExtensionBundle>

  export const moduleManifests: ReadonlyArray<{
    id: string
    version: string
    package: string
  }>
}
