import { existsSync } from 'node:fs'
import { join,resolve } from 'node:path'
import { CliError,type CommandContext,emit,rootOf,assertOneOf,write } from '../shared/command-context.js'
import { extensionId } from './generate-extension.js'
import { requireSlug } from './name.js'
import { extensionName } from '../extensions/installer.js'

/** Generate entity/repository/contract skeletons inside an extension. */
export async function generateDomain(context: CommandContext): Promise<void> {
  const extension = context.extension ? resolve(context.cwd, context.extension as string) : rootOf(context)
  const name = requireSlug(String(context.name ?? ''), 'domain name')
  const className = name.split('-').map((part) => part[0]!.toUpperCase() + part.slice(1)).join('')
  if (!/^[A-Z]/.test(className)) throw new CliError('Domain name must start with a letter', 2)
  const tableSuffix = name.replaceAll('-', '_')
  const scope = assertOneOf(context.scope as string | undefined, ['tenant', 'workspace', 'project', 'system'], 'scope', 'tenant')
  const naturalId = className[0]!.toLowerCase() + className.slice(1) + 'Id'
  const inheritedIds = scope === 'project' ? ['tenantId', 'workspaceId', 'projectId']
    : scope === 'workspace' ? ['tenantId', 'workspaceId']
    : scope === 'tenant' ? ['tenantId'] : []
  const idField = inheritedIds.includes(naturalId) ? naturalId.replace(/Id$/, 'RecordId') : naturalId
  const base = scope === 'workspace' ? 'WorkspaceEntity' : scope === 'project' ? 'ProjectEntity' : scope === 'system' ? 'ApplicationScopedEntity' : 'TenantEntity'
  const repositoryBase = scope === 'workspace' ? 'WorkspaceRepository' : scope === 'project' ? 'ProjectRepository' : scope === 'system' ? 'BaseRepository' : 'TenantRepository'
  const baseName = base === `${className}Entity` ? 'ScopeEntity' : base
  const repositoryBaseName = repositoryBase === `${className}Repository` ? 'ScopeRepository' : repositoryBase
  const dir = join(extension, 'src', 'server', name)
  if (existsSync(dir)) throw new CliError(`Domain directory already exists: ${dir}`, 2)
  const id = extensionId(await extensionName(extension))
  const prefix = name.replace(/[^a-z0-9]/g, '').slice(0, 3).padEnd(3, 'x')
  await write(join(dir, 'domain', 'entity', `${name}.entity.ts`), `import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { ${baseName === base ? base : `${base} as ${baseName}`}, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: '${id.split('.').at(-1)!.replace(/[^a-z0-9_]/g, '_')}_${tableSuffix}' })
export class ${className}Entity extends ${baseName} {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  ${idField}: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return '${prefix}'
  }

  @Property({ type: 'string', length: 128 })
  name!: string
}
`)
  await write(join(dir, 'repository', `${name}.repository.ts`), `import { ${repositoryBaseName === repositoryBase ? repositoryBase : `${repositoryBase} as ${repositoryBaseName}`} } from '@comlino/core/database'
import { ${className}Entity } from '../domain/entity/${name}.entity.js'

export class ${className}Repository extends ${repositoryBaseName}<${className}Entity> {
  constructor(db: ConstructorParameters<typeof ${repositoryBaseName}>[0]) {
    super(db, {
      entity: ${className}Entity,
      resource: '${id}.${name}:list',
      idField: '${idField}',
      updatableFields: ['name']
    })
  }
}
`)
  await write(join(dir, 'domain', 'status', `${name}.status.ts`), `import { defineCodes } from '@comlino/base'

export const ${className}Codes = defineCodes('${id.split('.').at(-1)!.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}', {
  INVALID_STATE: { httpStatus: 422, messageKey: '${id}.${name}.invalidState' }
})
`)
  await write(join(dir, 'index.ts'), `export * from './domain/entity/${name}.entity.js'\nexport * from './repository/${name}.repository.js'\nexport * from './domain/status/${name}.status.js'\n`)
  await emit(context, { created: dir, name, scope }, `Generated domain ${name} in ${dir}`)
}
