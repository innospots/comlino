/**
 * Start-phase contribution collection and freeze.
 *
 * contribute() is a pure definition collector: no DB, timers or external side
 * effects. Duplicate ids fail startup; pages/navigation require explicit override.
 */
import type { Realm, ScopeType, StatusCode } from '@comlino/base'
import { StatusRegistry } from '@comlino/base'
import { isAbsolute, resolve } from 'node:path'

/** Deployment target for a contribution. */
export type ContributionTarget = Realm

/** Extension/component/version that owns a contribution. */
export interface ContributionOwner {
  extensionId: string
  componentId: string
  version: string
}

/** An ORM entity contributed by an extension. */
export interface EntityContributionInput {
  /** MikroORM entity class (validated by the database component). */
  entity: Function
  /** Logical/physical table name for conflict detection. */
  tableName?: string
}

/** A per-dialect migration directory contributed by an extension. */
export interface MigrationContributionInput {
  /** Directory containing `sqlite/`, `mysql/`, `postgresql/` subdirectories. */
  directory: string
  /** Optional logical namespace; defaults to the extension persistence namespace. */
  namespace?: string
}

/** A stable authorization resource declaration. */
export interface ResourceDefinition {
  /** Stable `<extension>.<entity>:<action>` identifier. */
  code: string
  labelKey: string
  scope: ScopeType
  targets: ReadonlyArray<Realm>
  descriptionKey?: string
  /** Optional default data policy identifier. */
  defaultDataPolicyId?: string
}

/** Locale-keyed label used by the resource catalog. */
export type ResourceText = Readonly<Record<string, string>>

/** One resource entry in a plugin resource declaration. */
export interface ResourceCatalogEntry {
  /** Existing `<extension>.<entity>:<action>` resource code. */
  code: string
  displayName: ResourceText
  description?: ResourceText
  /** `view` groups page/menu visibility; other values are operation groups. */
  group: 'view' | 'operation' | string
  orderIndex?: number
}

/** One functional object/module under a domain. */
export interface ResourceCatalogModule {
  key: string
  displayName: ResourceText
  description?: ResourceText
  orderIndex?: number
  icon?: string
  entryPageKey?: string
  resources: ReadonlyArray<ResourceCatalogEntry>
}

/** One domain grouping in the resource catalog. */
export interface ResourceCatalogDomain {
  key: string
  displayName: ResourceText
  description?: ResourceText
  orderIndex?: number
  modules: ReadonlyArray<ResourceCatalogModule>
}

/** Plugin-owned resource catalog declaration (`plugin-declaration.yaml`). */
export interface ResourceCatalogDeclaration {
  apiVersion: 'comlino.resources/v1'
  kind: 'ResourceCatalog'
  metadata: {
    pluginId: string
    version: string
    displayName?: ResourceText
    description?: ResourceText
  }
  domains: ReadonlyArray<ResourceCatalogDomain>
}

/** Supported setting scope. */
export interface SettingScope {
  type: 'application' | 'tenant' | 'user'
}

/** A declared setting key, type, default and validator. */
export interface SettingDefinition {
  namespace: string
  key: string
  type: 'string' | 'number' | 'boolean' | 'json'
  defaultValue: unknown
  scopes: ReadonlyArray<SettingScope['type']>
  labelKey: string
  descriptionKey?: string
  /** Additional JSON Schema constraints for the value. */
  validator?: Readonly<Record<string, unknown>>
  /** Secret settings store references, never plaintext. */
  secret?: boolean
  /** Security floor that tenant/user overrides cannot weaken. */
  securityFloor?: boolean
}

/** One dictionary item declaration. */
export interface DictionaryItemDefinition {
  value: string
  labelKey: string
  sortOrder?: number
  status?: 'active' | 'inactive'
}

/** A dictionary declaration with stable code and items. */
export interface DictionaryDefinition {
  namespace: string
  code: string
  labelKey: string
  items: ReadonlyArray<DictionaryItemDefinition>
  scopes?: ReadonlyArray<'application' | 'tenant'>
}

/** A Pactor-native frontend module reference. */
export interface ModuleContribution {
  id: string
  package?: string
  path?: string
  /**
   * Absolute directory for a `path` reference, resolved against the declaring
   * contribution source's base directory (e.g. the extension artifact root).
   * Set during collection so consumers never need to know the artifact layout.
   */
  resolvedPath?: string
  targets: ReadonlyArray<Realm>
}

/** A default navigation entry; menu is not authorization. */
export interface NavigationContribution {
  code: string
  labelKey: string
  parentCode?: string
  path?: string
  pageId?: string
  resource?: string
  icon?: string
  sortOrder?: number
  targets?: ReadonlyArray<Realm>
  /** Navigation overrides are explicitly allowed by design. */
  override?: boolean
}

/** A page id and the resource required to read it. */
export interface PageContribution {
  id: string
  moduleId: string
  /** Resource required to read the page; page access is authorized independently. */
  resource: string
  path?: string
  targets?: ReadonlyArray<Realm>
  override?: boolean
}

/** A message catalog directory or inline catalogs. */
export interface MessageContribution {
  namespace: string
  /** Directory with `<locale>.json`, or inline catalogs by locale. */
  directory?: string
  messages?: Readonly<Record<string, Readonly<Record<string, string>>>>
}

/** Start-phase definition registrar passed to extensions. */
export interface ContributionRegistrar {
  entities(definitions: ReadonlyArray<EntityContributionInput | Function>): void
  migrations(directory: string | ReadonlyArray<string>): void
  statusCodes(definitions: ReadonlyArray<StatusCode> | Readonly<Record<string, StatusCode>>): void
  messages(namespace: string, directoryOrMessages: string | Readonly<Record<string, Readonly<Record<string, string>>>>): void
  resources(definitions: ReadonlyArray<ResourceDefinition>): void
  resourceCatalog(declaration: ResourceCatalogDeclaration): void
  settings(definitions: ReadonlyArray<SettingDefinition>): void
  dictionaries(definitions: ReadonlyArray<DictionaryDefinition>): void
  modules(references: ReadonlyArray<ModuleContribution>): void
  navigation(definitions: ReadonlyArray<NavigationContribution>): void
  pages(definitions: ReadonlyArray<PageContribution>): void
}

/** One extension/component contribution source. */
export interface ContributionSource {
  extensionId: string
  componentId: string
  version: string
  targets?: ReadonlyArray<Realm>
  /** Artifact/package root used to resolve relative resource directories. */
  baseDirectory?: string
  contribute(registrar: ContributionRegistrar): void | Promise<void>
}

/** Frozen contribution catalog for one application target. */
export interface ContributionSnapshot {
  entities: ReadonlyArray<EntityContributionInput & { owner: ContributionOwner }>
  migrations: ReadonlyArray<MigrationContributionInput & { owner: ContributionOwner }>
  statusCodes: ReadonlyArray<{ status: StatusCode; owner: ContributionOwner }>
  messages: ReadonlyArray<MessageContribution & { owner: ContributionOwner }>
  resources: ReadonlyArray<ResourceDefinition & { owner: ContributionOwner }>
  resourceCatalogs: ReadonlyArray<ResourceCatalogDeclaration & { owner: ContributionOwner }>
  settings: ReadonlyArray<SettingDefinition & { owner: ContributionOwner }>
  dictionaries: ReadonlyArray<DictionaryDefinition & { owner: ContributionOwner }>
  modules: ReadonlyArray<ModuleContribution & { owner: ContributionOwner }>
  navigation: ReadonlyArray<NavigationContribution & { owner: ContributionOwner }>
  pages: ReadonlyArray<PageContribution & { owner: ContributionOwner }>
}

interface Owned<T> {
  value: T
  owner: ContributionOwner
  targets?: ReadonlyArray<Realm>
}

const EXTENSION_ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/
const RESOURCE_CODE = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*:[a-z][a-z0-9-]*$/
/** Pactor module ids: dotted or hyphenated (upstream uses `pactor-app-profile`). */
const MODULE_ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/
const PAGE_ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/

function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value as Record<string, unknown>)) freeze(child)
  }
  return value
}

/**
 * Start-phase contribution collection. `contribute()` is a pure definition
 * collector: no DB connections, timers or external side effects.
 */
export class ContributionRegistry {
  private readonly entities: Owned<EntityContributionInput>[] = []
  private readonly migrations: Owned<MigrationContributionInput>[] = []
  private readonly statuses = new StatusRegistry()
  private readonly statusList: Array<{ status: StatusCode; owner: ContributionOwner; targets?: ReadonlyArray<Realm> }> = []
  private readonly messageList: Owned<MessageContribution>[] = []
  private readonly resourceList: Owned<ResourceDefinition>[] = []
  private readonly resourceCatalogList: Owned<ResourceCatalogDeclaration>[] = []
  private readonly settingList: Owned<SettingDefinition>[] = []
  private readonly dictionaryList: Owned<DictionaryDefinition>[] = []
  private readonly moduleList: Owned<ModuleContribution>[] = []
  private readonly navigationList: Owned<NavigationContribution>[] = []
  private readonly pageList: Owned<PageContribution>[] = []
  private frozen = false
  private frozenSnapshot?: ContributionSnapshot
  private readonly owners = new Map<string, ContributionOwner>()

  constructor(readonly target: Realm) {}

  async collect(source: ContributionSource): Promise<void> {
    this.assertOpen()
    if (!EXTENSION_ID.test(source.extensionId)) {
      throw new Error(`Invalid contribution extension id: ${source.extensionId}`)
    }
    const owner: ContributionOwner = {
      extensionId: source.extensionId,
      componentId: source.componentId,
      version: source.version
    }
    this.owners.set(`${owner.extensionId}@${owner.version}`, owner)
    const registrar = new SourceRegistrar(this, owner, source.targets, source.baseDirectory)
    await source.contribute(registrar)
  }

  /** @internal */
  addEntity(owner: ContributionOwner, input: EntityContributionInput | Function, targets?: ReadonlyArray<Realm>): void {
    const value: EntityContributionInput = typeof input === 'function' ? { entity: input } : input
    if (!value.entity || typeof value.entity !== 'function') throw new Error('Entity contribution must be a class')
    const tableName = value.tableName ?? value.entity.name
    const conflict = this.entities.find(
      (entry) =>
        (entry.value.tableName ?? entry.value.entity.name) === tableName &&
        this.targetMatches(entry.targets, targets)
    )
    if (conflict) {
      throw new Error(`Duplicate entity table "${tableName}" from ${conflict.owner.extensionId}`)
    }
    this.entities.push({ value, owner, targets })
  }

  /** @internal */
  addMigrations(owner: ContributionOwner, directory: string, targets?: ReadonlyArray<Realm>): void {
    if (!directory.trim()) throw new Error('Migration directory is required')
    const conflict = this.migrations.find(
      (entry) => entry.value.directory === directory && this.targetMatches(entry.targets, targets)
    )
    if (conflict) throw new Error(`Duplicate migration contribution ${directory}`)
    this.migrations.push({ value: { directory }, owner, targets })
  }

  /** @internal */
  addStatus(owner: ContributionOwner, status: StatusCode, targets?: ReadonlyArray<Realm>): void {
    this.statuses.register(status)
    this.statusList.push({ status, owner, targets })
  }

  /** @internal */
  addMessages(owner: ContributionOwner, contribution: MessageContribution, targets?: ReadonlyArray<Realm>): void {
    if (!contribution.namespace) throw new Error('Message namespace is required')
    this.messageList.push({ value: contribution, owner, targets })
  }

  /** @internal */
  addResource(owner: ContributionOwner, resource: ResourceDefinition, sourceTargets?: ReadonlyArray<Realm>): void {
    if (!RESOURCE_CODE.test(resource.code)) throw new Error(`Invalid resource code: ${resource.code}`)
    if (!resource.labelKey) throw new Error(`Resource ${resource.code} requires a labelKey`)
    if (resource.targets.length === 0) throw new Error(`Resource ${resource.code} must declare targets`)
    const effectiveTargets = sourceTargets
      ? resource.targets.filter((target) => sourceTargets.includes(target))
      : [...resource.targets]
    if (effectiveTargets.length === 0) return
    const effective: ResourceDefinition = { ...resource, targets: effectiveTargets }
    const conflict = this.resourceList.find(
      (entry) => entry.value.code === resource.code && this.intersects(entry.value.targets, effectiveTargets)
    )
    if (conflict) {
      throw new Error(`Duplicate resource ${resource.code} from ${conflict.owner.extensionId}`)
    }
    this.resourceList.push({ value: effective, owner })
  }

  /** @internal */
  addResourceCatalog(
    owner: ContributionOwner,
    declaration: ResourceCatalogDeclaration,
    targets?: ReadonlyArray<Realm>
  ): void {
    if (declaration.apiVersion !== 'comlino.resources/v1' || declaration.kind !== 'ResourceCatalog') {
      throw new Error('Resource catalog requires apiVersion comlino.resources/v1 and kind ResourceCatalog')
    }
    if (!declaration.metadata.pluginId || !declaration.metadata.version) {
      throw new Error('Resource catalog requires metadata.pluginId and metadata.version')
    }
    const conflict = this.resourceCatalogList.find(
      (entry) =>
        entry.value.metadata.pluginId === declaration.metadata.pluginId &&
        this.targetsOverlap(entry.targets, targets)
    )
    if (conflict) throw new Error(`Duplicate resource catalog ${declaration.metadata.pluginId}`)
    this.resourceCatalogList.push({ value: declaration, owner, targets })
  }

  /** @internal */
  addSetting(owner: ContributionOwner, setting: SettingDefinition, targets?: ReadonlyArray<Realm>): void {
    if (!setting.namespace || !setting.key) throw new Error('Setting namespace and key are required')
    if (setting.scopes.length === 0) throw new Error(`Setting ${setting.namespace}.${setting.key} requires scopes`)
    if (setting.secret && setting.type !== 'string') throw new Error('Secret settings must be strings (references)')
    const conflict = this.settingList.find(
      (entry) =>
        entry.value.namespace === setting.namespace &&
        entry.value.key === setting.key &&
        this.targetsOverlap(entry.targets, targets)
    )
    if (conflict) throw new Error(`Duplicate setting ${setting.namespace}.${setting.key}`)
    this.settingList.push({ value: setting, owner, targets })
  }

  /** @internal */
  addDictionary(owner: ContributionOwner, dictionary: DictionaryDefinition, targets?: ReadonlyArray<Realm>): void {
    if (!dictionary.namespace || !dictionary.code) throw new Error('Dictionary namespace and code are required')
    const conflict = this.dictionaryList.find(
      (entry) =>
        entry.value.namespace === dictionary.namespace &&
        entry.value.code === dictionary.code &&
        this.targetsOverlap(entry.targets, targets)
    )
    if (conflict) throw new Error(`Duplicate dictionary ${dictionary.namespace}.${dictionary.code}`)
    const values = new Set<string>()
    for (const item of dictionary.items) {
      if (values.has(item.value)) throw new Error(`Duplicate dictionary item ${dictionary.code}.${item.value}`)
      values.add(item.value)
    }
    this.dictionaryList.push({ value: dictionary, owner, targets })
  }

  /** @internal */
  addModule(owner: ContributionOwner, module: ModuleContribution): void {
    if (!MODULE_ID.test(module.id)) throw new Error(`Invalid module id: ${module.id}`)
    if ((module.package === undefined) === (module.path === undefined)) {
      throw new Error(`Module ${module.id} requires exactly one of package or path`)
    }
    const conflict = this.moduleList.find(
      (entry) => entry.value.id === module.id && this.intersects(entry.value.targets, module.targets)
    )
    if (conflict) throw new Error(`Duplicate module ${module.id} from ${conflict.owner.extensionId}`)
    this.moduleList.push({ value: module, owner })
  }

  /** @internal */
  addNavigation(owner: ContributionOwner, navigation: NavigationContribution): void {
    if (!navigation.code || !navigation.labelKey) throw new Error('Navigation code and labelKey are required')
    const conflict = this.navigationList.find(
      (entry) => entry.value.code === navigation.code && this.targetsOverlap(entry.value.targets, navigation.targets)
    )
    if (conflict && !navigation.override) {
      throw new Error(`Duplicate navigation ${navigation.code}; use override for an explicit replacement`)
    }
    this.navigationList.push({ value: navigation, owner })
  }

  /** @internal */
  addPage(owner: ContributionOwner, page: PageContribution): void {
    if (!PAGE_ID.test(page.id)) throw new Error(`Invalid page id: ${page.id}`)
    if (!page.moduleId || !page.resource) throw new Error(`Page ${page.id} requires moduleId and resource`)
    const conflict = this.pageList.find(
      (entry) => entry.value.id === page.id && this.targetsOverlap(entry.value.targets, page.targets)
    )
    if (conflict && !page.override) {
      throw new Error(`Duplicate page ${page.id}; use override for an explicit replacement`)
    }
    this.pageList.push({ value: page, owner })
  }

  /** Freeze collection and validate the final catalog for the application target. */
  freeze(): ContributionSnapshot {
    this.assertOpen()
    this.frozen = true
    this.statuses.freeze()
    const matches = (targets?: ReadonlyArray<Realm>) => this.targetMatches(targets)
    // Explicit overrides: later declarations replace earlier ones by key.
    const resolveOverrides = <T>(items: Owned<T>[], key: (value: T) => string, override: (value: T) => boolean): Owned<T>[] => {
      const result: Owned<T>[] = []
      for (const item of items) {
        if (!matches(item.targets)) continue
        if (override(item.value)) {
          const index = result.findIndex((entry) => key(entry.value) === key(item.value))
          if (index >= 0) result.splice(index, 1)
        }
        result.push(item)
      }
      return result
    }
    const navigation = resolveOverrides(this.navigationList, (value) => value.code, (value) => value.override === true)
    const pages = resolveOverrides(this.pageList, (value) => value.id, (value) => value.override === true)
    this.frozenSnapshot = freeze({
      entities: this.entities.filter((entry) => matches(entry.targets)).map((entry) => ({ ...entry.value, owner: entry.owner })),
      migrations: this.migrations.filter((entry) => matches(entry.targets)).map((entry) => ({ ...entry.value, owner: entry.owner })),
      statusCodes: this.statusList.filter((entry) => matches(entry.targets)).map((entry) => ({ status: entry.status, owner: entry.owner })),
      messages: this.messageList.filter((entry) => matches(entry.targets)).map((entry) => ({ ...entry.value, owner: entry.owner })),
      resources: this.resourceList
        .filter((entry) => entry.value.targets.includes(this.target))
        .map((entry) => ({ ...entry.value, owner: entry.owner })),
      resourceCatalogs: this.resourceCatalogList
        .filter((entry) => this.targetMatches(entry.targets))
        .map((entry) => ({ ...entry.value, owner: entry.owner })),
      settings: this.settingList.filter((entry) => matches(entry.targets)).map((entry) => ({ ...entry.value, owner: entry.owner })),
      dictionaries: this.dictionaryList.filter((entry) => matches(entry.targets)).map((entry) => ({ ...entry.value, owner: entry.owner })),
      modules: this.moduleList
        .filter((entry) => matches(entry.targets) && entry.value.targets.includes(this.target))
        .map((entry) => ({ ...entry.value, owner: entry.owner })),
      navigation: navigation.map((entry) => ({ ...entry.value, owner: entry.owner })),
      pages: pages.map((entry) => ({ ...entry.value, owner: entry.owner }))
    })
    const declared = new Set(this.frozenSnapshot.resources.map((resource) => resource.code))
    for (const catalog of this.frozenSnapshot.resourceCatalogs) {
      const seen = new Set<string>()
      for (const domain of catalog.domains) {
        for (const module of domain.modules) {
          for (const entry of module.resources) {
            if (seen.has(entry.code)) {
              throw new Error(`Duplicate resource catalog entry ${entry.code} in ${catalog.metadata.pluginId}`)
            }
            seen.add(entry.code)
            if (!declared.has(entry.code)) {
              throw new Error(`Resource catalog ${catalog.metadata.pluginId} references unknown resource ${entry.code}`)
            }
          }
        }
      }
    }
    return this.frozenSnapshot
  }

  get isFrozen(): boolean {
    return this.frozen
  }

  /** Frozen snapshot after collection; undefined before `freeze()`. */
  get snapshot(): ContributionSnapshot | undefined {
    return this.frozenSnapshot
  }

  ownerList(): ContributionOwner[] {
    return [...this.owners.values()]
  }

  private targetMatches(contributionTargets?: ReadonlyArray<Realm>, sourceTargets?: ReadonlyArray<Realm>): boolean {
    if (contributionTargets && contributionTargets.length > 0) return contributionTargets.includes(this.target)
    if (sourceTargets && sourceTargets.length > 0) return sourceTargets.includes(this.target)
    return true
  }

  private intersects(a: ReadonlyArray<Realm>, b: ReadonlyArray<Realm>): boolean {
    return a.some((target) => b.includes(target))
  }

  private targetsOverlap(a?: ReadonlyArray<Realm>, b?: ReadonlyArray<Realm>): boolean {
    const left = a ?? ['admin', 'portal', 'standalone']
    const right = b ?? ['admin', 'portal', 'standalone']
    return this.intersects(left, right)
  }

  private assertOpen(): void {
    if (this.frozen) throw new Error('Contribution registry is frozen')
  }
}

class SourceRegistrar implements ContributionRegistrar {
  constructor(
    private readonly registry: ContributionRegistry,
    private readonly owner: ContributionOwner,
    private readonly targets?: ReadonlyArray<Realm>,
    private readonly baseDirectory?: string
  ) {}

  private resolveDirectory(directory: string): string {
    if (!this.baseDirectory || isAbsolute(directory)) return directory
    return resolve(this.baseDirectory, directory)
  }

  entities(definitions: ReadonlyArray<EntityContributionInput | Function>): void {
    for (const definition of definitions) this.registry.addEntity(this.owner, definition, this.targets)
  }
  migrations(directory: string | ReadonlyArray<string>): void {
    const directories = typeof directory === 'string' ? [directory] : directory
    for (const item of directories) this.registry.addMigrations(this.owner, this.resolveDirectory(item), this.targets)
  }
  statusCodes(definitions: ReadonlyArray<StatusCode> | Readonly<Record<string, StatusCode>>): void {
    const values = Array.isArray(definitions) ? definitions : Object.values(definitions)
    for (const status of values) this.registry.addStatus(this.owner, status, this.targets)
  }
  messages(
    namespace: string,
    directoryOrMessages: string | Readonly<Record<string, Readonly<Record<string, string>>>>
  ): void {
    if (typeof directoryOrMessages === 'string') {
      this.registry.addMessages(this.owner, { namespace, directory: this.resolveDirectory(directoryOrMessages) }, this.targets)
    } else {
      this.registry.addMessages(this.owner, { namespace, messages: directoryOrMessages }, this.targets)
    }
  }
  resources(definitions: ReadonlyArray<ResourceDefinition>): void {
    for (const resource of definitions) this.registry.addResource(this.owner, resource, this.targets)
  }
  resourceCatalog(declaration: ResourceCatalogDeclaration): void {
    this.registry.addResourceCatalog(this.owner, declaration, this.targets)
  }
  settings(definitions: ReadonlyArray<SettingDefinition>): void {
    for (const setting of definitions) this.registry.addSetting(this.owner, setting, this.targets)
  }
  dictionaries(definitions: ReadonlyArray<DictionaryDefinition>): void {
    for (const dictionary of definitions) this.registry.addDictionary(this.owner, dictionary, this.targets)
  }
  modules(references: ReadonlyArray<ModuleContribution>): void {
    for (const module of references) {
      // Resolve `path` references against the source base directory (extension
      // artifact root) during collection so runtime consumers receive an
      // absolute path and never need to know the artifact layout.
      const resolved =
        module.path !== undefined && this.baseDirectory !== undefined && !isAbsolute(module.path)
          ? { ...module, resolvedPath: resolve(this.baseDirectory, module.path) }
          : module
      this.registry.addModule(this.owner, resolved)
    }
  }
  navigation(definitions: ReadonlyArray<NavigationContribution>): void {
    for (const navigation of definitions) this.registry.addNavigation(this.owner, navigation)
  }
  pages(definitions: ReadonlyArray<PageContribution>): void {
    for (const page of definitions) this.registry.addPage(this.owner, page)
  }
}
