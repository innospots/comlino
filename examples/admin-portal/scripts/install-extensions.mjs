#!/usr/bin/env node
/**
 * Install every package enabled by either realm, then write one lock per realm.
 *
 * Portal and admin have independent desired state and locks because the CLI
 * plans deployments per target. The artifact store itself is shared.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parse } from 'yaml'

const root = resolve(import.meta.dirname, '..')
const cli = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'comlino.cmd' : 'comlino')
const realms = ['portal', 'admin']

if (!existsSync(cli)) {
  console.error('comlino is not installed. Run "pnpm install" first.')
  process.exit(1)
}

/** extension id -> { dir, packageName, version } */
const packages = new Map()
for (const entry of readdirSync(join(root, 'packages'), { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const dir = join(root, 'packages', entry.name)
  const manifest = join(dir, 'extension.yaml')
  if (!existsSync(manifest)) continue
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const id = parse(readFileSync(manifest, 'utf8')).id
  packages.set(id, { dir, packageName: pkg.name, version: pkg.version })
}

/** id -> first realm that enables it */
const enabled = new Map()
for (const realm of realms) {
  const file = join(root, 'config', `extensions.${realm}.yaml`)
  const desired = parse(readFileSync(file, 'utf8'))
  for (const id of Object.keys(desired.extensions ?? {})) {
    if (!enabled.has(id)) enabled.set(id, realm)
  }
}

for (const [id, realm] of enabled) {
  const pkg = packages.get(id)
  if (!pkg) {
    console.error(`enabled extension ${id} has no packages/<name>/extension.yaml`)
    process.exit(1)
  }
  const tarballName = `${pkg.packageName.replace(/^@/, '').replaceAll('/', '-')}-${pkg.version}.tgz`
  const tarball = join(pkg.dir, tarballName)
  if (!existsSync(tarball)) {
    console.error(`missing ${tarball}; run "pnpm pack:packages" first`)
    process.exit(1)
  }
  console.log(`installing ${id} for ${realm} from ${tarball}`)
  execFileSync(cli, ['extension', 'install', tarball, '--target', realm], { cwd: root, stdio: 'inherit' })
}

for (const realm of realms) {
  const plan = join(root, `.plan.${realm}.json`)
  console.log(`planning ${realm} deployment`)
  execFileSync(cli, ['extension', 'plan', '--target', realm, '--out', plan], { cwd: root, stdio: 'inherit' })
  execFileSync(cli, ['extension', 'apply', plan], { cwd: root, stdio: 'inherit' })
  rmSync(plan, { force: true })
}
console.log('extensions installed')
