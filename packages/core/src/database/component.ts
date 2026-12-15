/**
 * Cordis component that creates the process-wide ORM and DatabaseService.
 *
 * The database service is registered only after optional schema initialization so
 * dependent components never query tables mid-initialization.
 */
import type { Context } from 'cordis'
import type { ConfigService } from '../config/index.js'
import type { ContributionSnapshot } from '../runtime/contributions.js'
import type { ComlinoComponentDefinition } from '../runtime/component-definition.js'
import { createOrm, type EntityClassLike, type Orm } from './driver.js'
import { validateEntityScopeCatalog } from './entity-scope.js'
import { DatabaseService } from './service.js'

/** Options for the database Cordis component. */
export interface DatabaseComponentOptions {
  config: ConfigService
  snapshot: ContributionSnapshot
  /** Framework/console entities that are not extension contributions. */
  entities?: ReadonlyArray<EntityClassLike>
  /** Test hook: pre-created ORM. */
  orm?: Orm
  memory?: boolean
  debug?: boolean
  /** Test/dev only: create the schema before dependent components start. */
  createSchema?: boolean
}

/**
 * Database component: one ORM per process. It is only installed when the
 * application configuration declares a database. Schema creation is never
 * automatic in production; use the migration job.
 */
export function databaseComponent(options: DatabaseComponentOptions): ComlinoComponentDefinition {
  return {
    id: 'core.database',
    provides: ['database'],
    inject: ['config', 'logging'],
    async apply(ctx: Context) {
      const database = options.config.config.database
      if (!database && !options.orm) throw new Error('Database component requires database configuration')
      const entities = [
        ...options.snapshot.entities.map((entry) => entry.entity as EntityClassLike),
        ...(options.entities ?? [])
      ]
      const orm =
        options.orm ??
        (await createOrm({
          database: database!,
          entities,
          memory: options.memory,
          debug: options.debug
        }))
      if (options.createSchema) {
        // Create the schema before the database service is registered so
        // dependent components cannot query tables mid-initialization.
        //
        // `update()` defaults to `dropTables: true`, which lets one realm's
        // partial entity set delete another realm's tables when both processes
        // share a database. Dev schema creation must only add/alter.
        await orm.schema.update({ dropTables: false })
      }
      // Validate entity scope metadata against the final schema: scoped entities
      // must own their scope columns; global tables carrying scope-like columns
      // are intentional (tenant registry, IAM, audit) and only listed for review.
      const scopeCatalog = validateEntityScopeCatalog([...orm.getMetadata().getAll().values()])
      const logger = ctx.get('logging')?.get('database')
      const globalWithColumns = scopeCatalog.filter(
        (entry) => entry.level === 'global' && entry.scopeColumnsPresent.length > 0
      )
      logger?.info({ entities: scopeCatalog.length, globalWithColumns }, 'entity scope catalog')
      const service = new DatabaseService(ctx, orm)
      logger?.info({ driver: database?.driver, entities: entities.length }, 'database initialized')
      return async () => {
        await service.close()
      }
    }
  }
}
