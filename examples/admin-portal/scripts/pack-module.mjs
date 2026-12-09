#!/usr/bin/env node
/**
 * Pack the current module package with a consumer-safe package.json.
 *
 * The workspace uses `catalog:` and `link:` for local development. `npm pack`
 * does not resolve either, so a raw tarball would carry protocols a consumer
 * cannot install. This script:
 *
 * 1. builds the module (dist + dist-module);
 * 2. temporarily rewrites `catalog:` entries with concrete versions and drops
 *    `devDependencies` (they are workspace-only and contain `link:` paths);
 * 3. runs `npm pack` into the package directory;
 * 4. restores package.json even when packing fails.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

const cwd = process.cwd()
const projectRoot = join(cwd, '..', '..')
const workspaceFile = join(projectRoot, 'pnpm-workspace.yaml')
const catalog = parse(readFileSync(workspaceFile, 'utf8')).catalog ?? {}
const packageFile = join(cwd, 'package.json')
const original = readFileSync(packageFile, 'utf8')
const pkg = JSON.parse(original)

/** Local workspace name -> version, used to resolve `workspace:` protocols. */
const workspaceVersions = new Map()
for (const root of ['packages', 'apps']) {
  for (const entry of readdirSync(join(projectRoot, root), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    try {
      const local = JSON.parse(readFileSync(join(projectRoot, root, entry.name, 'package.json'), 'utf8'))
      if (typeof local.name === 'string' && typeof local.version === 'string') {
        workspaceVersions.set(local.name, local.version)
      }
    } catch {
      // not a workspace package
    }
  }
}

function resolveWorkspace(value, name) {
  if (value === 'workspace:*' || value === 'workspace:^' || value === 'workspace:~') {
    const version = workspaceVersions.get(name)
    if (!version) throw new Error(`cannot resolve workspace version for ${name}`)
    return value === 'workspace:*' ? version : `${value.slice('workspace:'.length)}${version}`
  }
  return value
}

execFileSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['build'], {
  cwd,
  stdio: 'inherit'
})

const resolveCatalog = (value) =>
  value === 'catalog:' ? undefined : value

for (const field of ['dependencies', 'peerDependencies']) {
  if (!pkg[field]) continue
  for (const [name, value] of Object.entries(pkg[field])) {
    if (value === 'catalog:') {
      const resolved = catalog[name]
      if (!resolved) throw new Error(`catalog has no entry for ${name}`)
      pkg[field][name] = resolveCatalog(resolved)
    } else {
      pkg[field][name] = resolveWorkspace(value, name)
    }
  }
}
delete pkg.devDependencies
// Consumers only need the runtime manifest; workspace scripts reference paths
// that do not exist outside this repository.
delete pkg.scripts
writeFileSync(packageFile, `${JSON.stringify(pkg, null, 2)}\n`)

try {
  execFileSync('npm', ['pack', '--pack-destination', cwd, '--ignore-scripts'], {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, INIT_CWD: cwd }
  })
} finally {
  writeFileSync(packageFile, original)
}
