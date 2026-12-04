/**
 * Extension migration coordination.
 *
 * Collects extension migration directories into a MigrationCatalog and delegates
 * to Core MigrationRunner under the single migration job. History is checksummed
 * and immutable; startup does not perform destructive migrations.
 */
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { DatabaseService } from '@comlino/core/database'
import { MigrationCatalog, MigrationRunner, type SqlDialect } from '@comlino/core/database'
import type { DatabaseConfig } from '@comlino/core/config'
import type { InstalledArtifact } from '../store/index.js'

/** Core database services and optional framework migration sources. */
export interface ExtensionMigrationCoordinatorOptions {
  db: DatabaseService
  database: DatabaseConfig
  /** Framework/base migration sources that always run first. */
  frameworkSources?: ReadonlyArray<{ extensionId: string; directory: string }>
}

/**
 * Collect extension migrations in dependency order and run them exactly once
 * under the single migration job. Checksums make history immutable.
 */
export class ExtensionMigrationCoordinator {
  constructor(private readonly options: ExtensionMigrationCoordinatorOptions) {}

  /** Build a migration catalog in dependency order. */
  catalog(artifacts: ReadonlyArray<InstalledArtifact>, order?: ReadonlyArray<string>): MigrationCatalog {
    const catalog = new MigrationCatalog()
    for (const source of this.options.frameworkSources ?? []) catalog.add(source)
    const namespaces = new Set<string>()
    const ordered = order
      ? order.map((id) => artifacts.find((artifact) => artifact.id === id)).filter((artifact): artifact is InstalledArtifact => !!artifact)
      : artifacts
    for (const artifact of ordered) {
      const persistence = artifact.manifest.persistence
      if (!persistence) continue
      if (namespaces.has(persistence.namespace)) {
        throw new Error(`Duplicate persistence namespace ${persistence.namespace} (${artifact.id})`)
      }
      namespaces.add(persistence.namespace)
      const directory = resolve(artifact.path, persistence.migrations)
      if (!existsSync(directory)) {
        throw new Error(`Migration directory missing for ${artifact.id}: ${persistence.migrations}`)
      }
      catalog.add({ extensionId: artifact.id, directory, namespace: persistence.namespace })
    }
    return catalog
  }

  /** Run extension migrations through the Core MigrationRunner. */
  async run(
    artifacts: ReadonlyArray<InstalledArtifact>,
    options: { order?: ReadonlyArray<string>; continueOnError?: boolean } = {}
  ): Promise<{ applied: number; skipped: number; failed: number }> {
    const dialect = this.options.database.driver as SqlDialect
    const catalog = this.catalog(artifacts, options.order)
    const runner = new MigrationRunner(this.options.db, catalog, this.options.database)
    const result = await runner.run({
      dialect,
      order: options.order,
      continueOnError: options.continueOnError
    })
    return { applied: result.applied.length, skipped: result.skipped.length, failed: result.failed.length }
  }

  /** Read applied migration records for diagnostics. */
  async status(artifacts: ReadonlyArray<InstalledArtifact>): Promise<Array<{ id: string; dialect: string; status: string; checksum: string }>> {
    const dialect = this.options.database.driver as SqlDialect
    const catalog = this.catalog(artifacts)
    const runner = new MigrationRunner(this.options.db, catalog, this.options.database)
    const records = await runner.records(dialect)
    return records.map((record) => ({
      id: `${record.extensionId}:${record.migrationId}`,
      dialect: record.dialect,
      status: record.status,
      checksum: record.checksum
    }))
  }
}
