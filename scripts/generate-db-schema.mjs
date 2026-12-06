#!/usr/bin/env node
/**
 * 从当前 ORM 实体生成默认数据库结构。
 *
 * 用法：
 *   pnpm build
 *   node scripts/generate-db-schema.mjs
 *
 * 生成结果：
 *   schemas/database/<dialect>/ddl/001_console_schema.sql
 *   schemas/database/<dialect>/ddl/002_framework_migration.sql
 *   schemas/database/<dialect>/dml/001_console_seed.sql
 *
 * SQLite 的 001 文件直接使用 MikroORM SchemaGenerator 输出，确保与实体一致；
 * MySQL/PostgreSQL 由同一份 metadata 生成（列类型、索引、唯一约束按方言映射）。
 */
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createOrm } from '../packages/core/dist/database/index.js'
import { consoleEntities } from '../packages/console/dist/index.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const outRoot = join(root, 'schemas', 'database')
const APP_ID = 'example-saas'
const dialects = ['sqlite', 'mysql', 'postgresql']

const database = {
  driver: 'sqlite',
  connection: { filename: ':memory:' },
  options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
}

const schemaCapabilities = { tenantProfile: true, organization: true, workspace: true, project: true }
const entities = [
  ...consoleEntities('admin', schemaCapabilities),
  ...consoleEntities('portal', schemaCapabilities)
]
const orm = await createOrm({ database, entities, memory: true })
const metadata = [...orm.getMetadata().getAll().values()]
const sqliteSchema = await orm.schema.getCreateSchemaSQL()
await orm.close(true)

const q = (dialect, value) => (dialect === 'postgresql' ? `"${value}"` : `\`${value}\``)
const now = (dialect) => (dialect === 'mysql' ? 'CURRENT_TIMESTAMP(3)' : 'CURRENT_TIMESTAMP')
const bool = (dialect, value) => (dialect === 'postgresql' ? (value ? 'true' : 'false') : value ? '1' : '0')
const json = (dialect, value) => (dialect === 'postgresql' ? `'${value}'::jsonb` : `'${value}'`)
const seedId = (prefix, sequence) => `${prefix}_${String(sequence).padStart(12, '0')}`
const indexName = (dialect, name) => {
  const max = dialect === 'mysql' ? 64 : dialect === 'postgresql' ? 63 : 255
  if (name.length <= max) return name
  const hash = createHash('sha1').update(name).digest('hex').slice(0, 8)
  return `${name.slice(0, max - 9)}_${hash}`
}

function columnType(dialect, property) {
  const type = property.type
  if (type === 'bigint' || type === 'BigIntType') return 'bigint'
  if (type === 'number' || type === 'integer') return dialect === 'postgresql' ? 'integer' : 'int'
  if (type === 'boolean') return dialect === 'postgresql' ? 'boolean' : 'tinyint(1)'
  if (type === 'datetime') return dialect === 'postgresql' ? 'timestamptz' : 'datetime(3)'
  if (type === 'json' || type === 'JsonType') return dialect === 'postgresql' ? 'jsonb' : 'json'
  if (type === 'string') {
    const length = Number(property.length ?? 0)
    if (dialect === 'sqlite') return 'text'
    return length > 0 && length <= 2048 ? `varchar(${length})` : 'text'
  }
  return 'text'
}

function defaultSql(dialect, property) {
  const value = property.default
  if (value === undefined) return ''
  if (typeof value === 'boolean') return ` default ${bool(dialect, value)}`
  if (typeof value === 'number') return ` default ${value}`
  if (typeof value === 'string') {
    if (/^-?\d+$/.test(value)) return ` default ${value}`
    return ` default '${value.replaceAll("'", "''")}'`
  }
  return ''
}

function columnsFor(dialect, table) {
  return table.props
    .filter((property) => property.fieldNames?.length === 1)
    .map((property) => {
      const name = property.fieldNames[0]
      const parts = [`  ${q(dialect, name)} ${columnType(dialect, property)}`]
      if (property.nullable) parts.push('null')
      else parts.push('not null')
      if (property.primary) parts.push('primary key')
      const def = defaultSql(dialect, property)
      if (def) parts.push(def.trim())
      return parts.join(' ')
    })
}

function indexesFor(dialect, table) {
  const result = []
  const fields = (properties) =>
    properties.map((name) => table.props.find((property) => property.name === name)?.fieldNames?.[0] ?? name)
  for (const index of table.indexes ?? []) {
    const names = fields(index.properties ?? [])
    if (names.length === 0) continue
    const name = indexName(dialect, index.name ?? `${table.tableName}_${names.join('_')}_index`)
    result.push(`create index ${q(dialect, name)} on ${q(dialect, table.tableName)} (${names.map((n) => q(dialect, n)).join(', ')});`)
  }
  // @Index() on a single property is stored on the property, not meta.indexes.
  for (const property of table.props) {
    if (property.index !== true) continue
    const name = indexName(dialect, `${table.tableName}_${property.fieldNames[0]}_index`)
    result.push(`create index ${q(dialect, name)} on ${q(dialect, table.tableName)} (${q(dialect, property.fieldNames[0])});`)
  }
  for (const unique of table.uniques ?? []) {
    const names = fields(unique.properties ?? [])
    if (names.length === 0) continue
    const name = indexName(dialect, unique.name ?? `${table.tableName}_${names.join('_')}_unique`)
    result.push(`create unique index ${q(dialect, name)} on ${q(dialect, table.tableName)} (${names.map((n) => q(dialect, n)).join(', ')});`)
  }
  return result
}

function tableSql(dialect, table) {
  const columns = columnsFor(dialect, table)
  const body = columns.join(',\n')
  const suffix = dialect === 'mysql' ? ' engine=InnoDB default charset=utf8mb4' : ''
  return `create table ${q(dialect, table.tableName)} (\n${body}\n)${suffix};`
}

function migrationTableSql(dialect) {
  const t = q(dialect, 'cm_extension_migration')
  const id = (name) => q(dialect, name)
  const text = (length) => (dialect === 'sqlite' ? 'text' : `varchar(${length})`)
  const datetime = dialect === 'sqlite' ? 'datetime' : dialect === 'mysql' ? 'datetime(3)' : 'timestamptz'
  const suffix = dialect === 'mysql' ? ' engine=InnoDB default charset=utf8mb4' : ''
  return `create table if not exists ${t} (
  ${id('extension_id')} ${text(128)} not null,
  ${id('migration_id')} ${text(128)} not null,
  ${id('dialect')} ${text(16)} not null,
  ${id('checksum')} ${text(128)} not null,
  ${id('status')} ${text(16)} not null,
  ${id('applied_at')} ${datetime} null,
  ${id('error')} text null,
  primary key (${id('extension_id')}, ${id('migration_id')}, ${id('dialect')})
)${suffix};`
}

function ddlFor(dialect) {
  const sorted = [...metadata].sort((a, b) => a.tableName.localeCompare(b.tableName))
  const tables = sorted.map((table) => tableSql(dialect, table))
  const indexes = sorted.flatMap((table) => indexesFor(dialect, table))
  return [
    `-- Comlino default console schema`,
    `-- dialect: ${dialect}`,
    `-- 由 scripts/generate-db-schema.mjs 从当前 ORM 实体生成，请勿手工编辑。`,
    ``,
    ...tables,
    ``,
    ...indexes,
    ``
  ].join('\n')
}

function dmlFor(dialect) {
  const dictionary = (id, code, labelKey, system = 1) => {
    const conflict = dialect === 'sqlite'
      ? 'insert or ignore'
      : dialect === 'mysql'
        ? 'insert ignore'
        : 'insert'
    const tail = dialect === 'postgresql' ? ' on conflict do nothing' : ''
    return `${conflict} into ${q(dialect, 'cm_dictionary')} (${q(dialect, 'dictionary_id')}, ${q(dialect, 'created_at')}, ${q(dialect, 'updated_at')}, ${q(dialect, 'application_id')}, ${q(dialect, 'scope_key')}, ${q(dialect, 'namespace')}, ${q(dialect, 'code')}, ${q(dialect, 'label_key')}, ${q(dialect, 'status')}, ${q(dialect, 'system')}) values ('${id}', ${now(dialect)}, ${now(dialect)}, '${APP_ID}', 'app', 'console', '${code}', '${labelKey}', 'ACTIVE', ${bool(dialect, system)})${tail};`
  }
  const item = (id, dictionaryId, value, labelKey, sortOrder) => {
    const conflict = dialect === 'sqlite'
      ? 'insert or ignore'
      : dialect === 'mysql'
        ? 'insert ignore'
        : 'insert'
    const tail = dialect === 'postgresql' ? ' on conflict do nothing' : ''
    return `${conflict} into ${q(dialect, 'cm_dictionary_item')} (${q(dialect, 'dictionary_item_id')}, ${q(dialect, 'created_at')}, ${q(dialect, 'updated_at')}, ${q(dialect, 'dictionary_id')}, ${q(dialect, 'value')}, ${q(dialect, 'label_key')}, ${q(dialect, 'label_i18n')}, ${q(dialect, 'sort_order')}, ${q(dialect, 'status')}) values ('${id}', ${now(dialect)}, ${now(dialect)}, '${dictionaryId}', '${value}', '${labelKey}', ${json(dialect, '{}')}, ${sortOrder}, 'ACTIVE')${tail};`
  }
  const setting = (id, key, value, version = 1) => {
    const conflict = dialect === 'sqlite'
      ? 'insert or ignore'
      : dialect === 'mysql'
        ? 'insert ignore'
        : 'insert'
    const tail = dialect === 'postgresql' ? ' on conflict do nothing' : ''
    return `${conflict} into ${q(dialect, 'cm_setting')} (${q(dialect, 'setting_id')}, ${q(dialect, 'created_at')}, ${q(dialect, 'updated_at')}, ${q(dialect, 'application_id')}, ${q(dialect, 'realm')}, ${q(dialect, 'scope_key')}, ${q(dialect, 'key')}, ${q(dialect, 'value_json')}, ${q(dialect, 'version')}, ${q(dialect, 'updated_by')}) values ('${id}', ${now(dialect)}, ${now(dialect)}, '${APP_ID}', 'portal', 'app', '${key}', ${json(dialect, value)}, ${version}, 'seed')${tail};`
  }
  return [
    `-- Comlino optional console seed (${dialect})`,
    `-- application_id 使用示例应用 example-saas；实际应用可替换或删除本文件。`,
    `-- 运行时 DictionaryService/SettingsService 仍会按定义同步，重复执行是安全的。`,
    ``,
    dictionary(seedId('dic', 1), 'record-status', 'console.dictionary.recordStatus'),
    dictionary(seedId('dic', 2), 'member-status', 'console.dictionary.memberStatus'),
    item(seedId('dit', 1), seedId('dic', 1), 'ACTIVE', 'console.dictionary.recordStatus.active', 1),
    item(seedId('dit', 2), seedId('dic', 1), 'DISABLED', 'console.dictionary.recordStatus.disabled', 2),
    item(seedId('dit', 3), seedId('dic', 1), 'ARCHIVED', 'console.dictionary.recordStatus.archived', 3),
    item(seedId('dit', 4), seedId('dic', 2), 'ACTIVE', 'console.dictionary.memberStatus.active', 1),
    item(seedId('dit', 5), seedId('dic', 2), 'INVITED', 'console.dictionary.memberStatus.invited', 2),
    item(seedId('dit', 6), seedId('dic', 2), 'REMOVED', 'console.dictionary.memberStatus.removed', 3),
    setting(seedId('set', 1), 'console.pagination.pageSize', '20'),
    setting(seedId('set', 2), 'console.file.maxBytes', '536870912'),
    setting(seedId('set', 3), 'console.locale.default', '"zh-CN"'),
    ``
  ].join('\n')
}

for (const dialect of dialects) {
  const base = join(outRoot, dialect)
  await mkdir(join(base, 'ddl'), { recursive: true })
  await mkdir(join(base, 'dml'), { recursive: true })
  const schema = dialect === 'sqlite'
    ? [`-- Comlino default console schema`, `-- dialect: sqlite`, `-- 由 scripts/generate-db-schema.mjs 从当前 ORM 实体生成，请勿手工编辑。`, ``, sqliteSchema].join('\n')
    : ddlFor(dialect)
  await writeFile(join(base, 'ddl', '001_console_schema.sql'), schema.trimEnd() + '\n')
  await writeFile(join(base, 'ddl', '002_framework_migration.sql'), migrationTableSql(dialect) + '\n')
  await writeFile(join(base, 'dml', '001_console_seed.sql'), dmlFor(dialect))
}

console.log(`generated ${dialects.length} dialects under ${outRoot}`)
