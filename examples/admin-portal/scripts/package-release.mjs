#!/usr/bin/env node
/**
 * Build self-contained distribution tarballs, one per realm.
 *
 * Output: `distribution/<name>.tgz` (ignored by git).
 * A distribution package contains:
 *   apps/<realm>/        built server + web + config + shell YAML
 *   extensions/          only the artifacts enabled for that realm
 *   packages/            framework/example package dists needed by node resolution
 *   node_modules/        runtime-only dependency tree (dev/client packages pruned)
 *   scripts/service.mjs  start / stop / restart / status
 *   release.json         realm, port, health path, app dir
 *
 * Run `pnpm build` first, then `pnpm release`.
 */
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { basename, join, relative } from 'node:path'
import { parse } from 'yaml'

const projectRoot = join(import.meta.dirname, '..')
const repoRoot = join(projectRoot, '..', '..')
const distributionRoot = join(projectRoot, 'distribution')
const requested = process.argv.slice(2).filter((value) => value === 'portal' || value === 'admin')
const realms = requested.length > 0 ? requested : ['portal', 'admin']

function copy(source, target, filter) {
  cpSync(source, target, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (path) => (filter ? filter(path) : true)
  })
}

function relinkComlino(nodeModules, packagesDir) {
  const scope = join(nodeModules, '@comlino')
  if (!existsSync(scope)) return
  for (const entry of readdirSync(scope)) {
    const link = join(scope, entry)
    if (!lstatSync(link).isSymbolicLink()) continue
    const target = join(packagesDir, entry)
    rmSync(link, { force: true })
    symlinkSync(relative(scope, target), link)
  }
}

function packageDirectories(root) {
  const result = []
  if (!existsSync(root)) return result
  for (const entry of readdirSync(root)) {
    const dir = join(root, entry)
    if (existsSync(join(dir, 'package.json'))) result.push(dir)
  }
  return result
}

function copyPackage(source, target) {
  copy(source, target, (path) => {
    const name = basename(path)
    if (name === 'src' || name === 'test' || name === '.git') return false
    return true
  })
  // `dist` must exist for a package that is imported at runtime.
  if (!existsSync(join(target, 'dist')) && existsSync(join(source, 'dist'))) {
    copy(join(source, 'dist'), join(target, 'dist'))
  }
}

/**
 * Remove build/client-only packages from the vendored store. The release only
 * runs the server half: TypeScript, Vite, Pactor UI, React and multi-platform
 * esbuild/rolldown binaries are not runtime dependencies.
 */
const DEV_ONLY = [
  /^typescript@/,
  /^tsx@/,
  /^vite@/,
  /^vitest@/,
  /^@vitejs\+/,
  /^esbuild@/,
  /^@esbuild\+/,
  /^rolldown@/,
  /^@rolldown\+/,
  /^@pactor-app\+/,
  /^react@/,
  /^react-dom@/,
  /^lucide-react@/,
  /^date-fns@/,
  /^@base-ui\+/,
  /^@codemirror\+/,
  /^@lezer\+/,
  /^@babel\+/,
  /^pino-pretty@/,
  /^better-sqlite3@12\./
]

function removeSourceMaps(root) {
  if (!existsSync(root)) return
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) {
        walk(path)
      } else if (entry.isFile() && path.endsWith('.map')) {
        rmSync(path, { force: true })
      }
    }
  }
  walk(root)
}

function pruneRuntimeModules(staging) {
  const store = join(staging, 'node_modules', '.pnpm')
  if (!existsSync(store)) return
  for (const entry of readdirSync(store)) {
    if (DEV_ONLY.some((pattern) => pattern.test(entry))) {
      rmSync(join(store, entry), { recursive: true, force: true })
    }
  }
}

function releaseRealm(realm) {
  const appSource = join(projectRoot, 'apps', realm)
  const appPackage = JSON.parse(readFileSync(join(appSource, 'package.json'), 'utf8'))
  const prodConfig = parse(readFileSync(join(appSource, 'config/application.prod.yaml'), 'utf8'))
  const lockFile = join(projectRoot, 'config', `extensions.${realm}.lock.yaml`)
  const desiredFile = join(projectRoot, 'config', `extensions.${realm}.yaml`)
  if (!existsSync(lockFile)) {
    throw new Error(`missing ${lockFile}; run "pnpm build" first`)
  }

  const name = `admin-portal-${realm}-${appPackage.version}`
  const staging = join(distributionRoot, `.staging-${realm}`)
  rmSync(staging, { recursive: true, force: true })
  mkdirSync(staging, { recursive: true })

  // Application build, config, shell YAML and public assets.
  copy(appSource, join(staging, 'apps', realm), (path) => {
    const name = basename(path)
    return name !== 'node_modules' && name !== 'data' && name !== 'test' && name !== '.vite'
  })

  // Only the artifacts enabled for this realm.
  const lock = parse(readFileSync(lockFile, 'utf8'))
  for (const entry of lock.extensions ?? []) {
    const artifact = join(
      projectRoot,
      'extensions',
      entry.id,
      entry.version,
      entry.digest.replace(/^sha256:/, '')
    )
    if (!existsSync(artifact)) throw new Error(`missing installed artifact ${artifact}`)
    const target = join(staging, 'extensions', entry.id, entry.version, entry.digest.replace(/^sha256:/, ''))
    mkdirSync(join(target, '..'), { recursive: true })
    copy(artifact, target)
  }

  copy(desiredFile, join(staging, 'config', `extensions.${realm}.yaml`))
  copy(lockFile, join(staging, 'config', `extensions.${realm}.lock.yaml`))
  mkdirSync(join(staging, 'data'), { recursive: true })
  writeFileSync(join(staging, 'data', '.gitkeep'), '')

  // Package dists needed by node resolution. The framework packages live at the
  // repository root; example packages are local to this project.
  for (const source of [
    ...packageDirectories(join(repoRoot, 'packages')),
    ...packageDirectories(join(projectRoot, 'packages'))
  ]) {
    const target = join(staging, 'packages', basename(source))
    copyPackage(source, target)
  }

  // Vendored dependency tree. Symlinks are preserved; only the workspace
  // framework links need rewriting because the release has its own packages/ dir.
  copy(join(projectRoot, 'node_modules'), join(staging, 'node_modules'))
  // Framework packages resolve their own dependencies from the repository root
  // store; merge those entries so package-level symlinks also resolve here.
  mkdirSync(join(staging, 'node_modules', '.pnpm'), { recursive: true })
  execFileSync('rsync', [
    '-a',
    '--ignore-existing',
    `${join(repoRoot, 'node_modules', '.pnpm')}/`,
    `${join(staging, 'node_modules', '.pnpm')}/`
  ])
  removeSourceMaps(join(staging, 'apps', realm, 'dist'))
  pruneRuntimeModules(staging)
  relinkComlino(join(staging, 'node_modules'), join(staging, 'packages'))
  for (const entry of readdirSync(join(staging, 'packages'))) {
    relinkComlino(join(staging, 'packages', entry, 'node_modules'), join(staging, 'packages'))
  }

  copy(join(projectRoot, '.env.example'), join(staging, '.env.example'))
  mkdirSync(join(staging, 'scripts'), { recursive: true })
  copy(join(projectRoot, 'scripts', 'service.mjs'), join(staging, 'scripts', 'service.mjs'))
  copy(join(projectRoot, 'scripts', 'service.sh'), join(staging, 'scripts', 'service.sh'))
  execFileSync('chmod', ['+x', join(staging, 'scripts', 'service.sh'), join(staging, 'scripts', 'service.mjs')])

  const port = prodConfig.server?.port ?? (realm === 'admin' ? 8091 : 8092)
  writeFileSync(
    join(staging, 'release.json'),
    `${JSON.stringify(
      {
        realm,
        version: appPackage.version,
        appDir: `apps/${realm}`,
        profile: 'prod',
        port,
        healthPath: '/health/ready'
      },
      null,
      2
    )}\n`
  )
  writeFileSync(
    join(staging, 'package.json'),
    `${JSON.stringify(
      {
        name,
        version: appPackage.version,
        private: true,
        type: 'module',
        scripts: {
          start: 'node scripts/service.mjs start',
          stop: 'node scripts/service.mjs stop',
          restart: 'node scripts/service.mjs restart',
          status: 'node scripts/service.mjs status',
          'status:json': 'node scripts/service.mjs status --json',
          service: 'sh scripts/service.sh'
        },
        engines: { node: '>=22.11.0' }
      },
      null,
      2
    )}\n`
  )
  writeFileSync(
    join(staging, 'README.md'),
    `# ${name}

Unpack and run:

\`\`\`bash
# production: set DB_* and keys in .env or the environment
./scripts/service.sh start
./scripts/service.sh status
./scripts/service.sh stop

# local smoke test with SQLite
COMLINO_PROFILE=dev ./scripts/service.sh start
\`\`\`

The package includes the built ${realm} app, its extension artifacts and a
runtime-only node_modules tree (build/client tooling is pruned). Logs go to \`logs/${realm}.log\`; PID state is in
\`.run/${realm}.pid\`.
`
  )

  mkdirSync(distributionRoot, { recursive: true })
  const output = join(distributionRoot, `${name}.tgz`)
  execFileSync('tar', ['-czf', output, '-C', staging, '.'], { stdio: 'inherit' })
  rmSync(staging, { recursive: true, force: true })
  const size = execFileSync('du', ['-sh', output], { encoding: 'utf8' }).trim()
  console.log(`packed ${output} (${size})`)
}

for (const realm of realms) releaseRealm(realm)
