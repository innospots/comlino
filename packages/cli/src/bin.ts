/**
 * Commander command tree and global CLI entry.
 *
 * This file only parses flags and maps them to runCommand(); command behavior
 * lives in commands.ts. Global options are resolved into CommandContext.
 */
import { pathToFileURL } from 'node:url'
import { Command } from 'commander'
import { CliError, runCommand, type CommandContext } from './commands.js'
import { CLI_VERSION } from './shared/command-context.js'

/** Parse argv, dispatch the command and let errors reach the bin wrapper. */
export async function runCli(argv = process.argv): Promise<void> {
  const program = new Command()
  program
    .name('comlino')
    .description('Comlino framework CLI')
    .version(CLI_VERSION)
    .option('--root <dir>', 'application root (defaults to workspace marker)')
    .option('--json', 'machine-readable output on stdout')
    .option('--profile <profile>', 'configuration profile', 'dev')
    .showHelpAfterError()

  const contextOf = (): CommandContext => ({
    root: program.opts().root,
    json: program.opts().json === true,
    profile: program.opts().profile,
    cwd: process.cwd()
  })

  program
    .command('create <name>')
    .description('create an application from a preset')
    .option('--preset <preset>', 'minimal|service|console|portal|admin-portal', 'minimal')
    .option('--dir <dir>', 'target directory')
    .action(async (name: string, options: { preset: string; dir?: string }) => {
      await runCommand('create', { ...contextOf(), name, preset: options.preset, dir: options.dir })
    })

  const generate = program.command('generate').description('generate extension or domain code')
  generate
    .command('extension <name>')
    .option('--type <type>', 'backend|ui|fullstack', 'fullstack')
    .option('--dir <dir>', 'output directory')
    .action(async (name: string, options: { type: string; dir?: string }) => {
      await runCommand('generate-extension', { ...contextOf(), name, type: options.type, dir: options.dir })
    })
  generate
    .command('domain <name>')
    .option('--extension <dir>', 'extension directory')
    .option('--scope <scope>', 'tenant|workspace|project|system', 'tenant')
    .action(async (name: string, options: { extension?: string; scope: string }) => {
      await runCommand('generate-domain', { ...contextOf(), name, extension: options.extension, scope: options.scope })
    })

  program
    .command('dev')
    .description('start the application in development mode')
    .option('--target <target>', 'admin|portal|all', 'all')
    .action(async (options: { target: string }) => {
      await runCommand('dev', { ...contextOf(), target: options.target })
    })

  program.command('check').description('check config, manifests, extensions, DSL and resource catalogs').action(async () => {
    await runCommand('check', contextOf())
  })
  program.command('doctor').description('diagnose environment, config and installed extension artifacts').action(async () => {
    await runCommand('doctor', contextOf())
  })
  program
    .command('test')
    .description('run unit/contract tests against a driver')
    .option('--driver <driver>', 'sqlite|mysql|postgresql', 'sqlite')
    .action(async (options: { driver: string }) => {
      await runCommand('test', { ...contextOf(), driver: options.driver })
    })
  program
    .command('build')
    .description('build server and client distributions')
    .option('--target <target>', 'admin|portal|all', 'all')
    .action(async (options: { target: string }) => {
      await runCommand('build', { ...contextOf(), target: options.target })
    })
  program
    .command('release')
    .description('build and package immutable per-realm artifacts')
    .option('--target <target>', 'admin|portal|all', 'all')
    .action(async (options: { target: string }) => {
      await runCommand('release', { ...contextOf(), target: options.target })
    })
  program
    .command('start')
    .description('start a built application')
    .option('--target <target>', 'admin|portal|standalone', 'portal')
    .action(async (options: { target: string }) => {
      await runCommand('start', { ...contextOf(), target: options.target })
    })

  const db = program.command('db').description('database migration commands')
  db.command('status').action(async () => runCommand('db-status', contextOf()))
  db.command('plan').action(async () => runCommand('db-plan', contextOf()))
  db.command('migrate').action(async () => runCommand('db-migrate', contextOf()))
  db.command('generate <name>').option('--extension <dir>', 'extension directory').option('--dialect <dialect>', 'sqlite|mysql|postgresql').action(
    async (name: string, options: { dialect: string; extension?: string }) => {
      await runCommand('db-generate', { ...contextOf(), name, extension: options.extension, dialect: options.dialect })
    }
  )
  db.command('seed').action(async () => runCommand('db-seed', contextOf()))

  const extension = program.command('extension').description('extension lifecycle')
  extension
    .command('install <source>')
    .option('--format <format>', 'auto|zip|tgz|dir')
    .option('--target <target>', 'admin|portal|standalone', 'portal')
    .option('--ref <ref>', 'Git ref/commit')
    .option('--git-host <hosts>', 'comma-separated allowed Git hosts')
    .action(async (source: string, options: { format?: string; target: string; ref?: string; gitHost?: string }) => {
      await runCommand('extension-install', { ...contextOf(), source, format: options.format, target: options.target, ref: options.ref, gitHosts: options.gitHost })
    })
  extension
    .command('validate <path>')
    .action(async (path: string) => {
      await runCommand('extension-validate', { ...contextOf(), path })
    })
  extension
    .command('explain [path]')
    .description('explain extension.yaml, package.json, pactor.module.json and resource-catalog.yaml')
    .action(async (path?: string) => {
      await runCommand('extension-explain', { ...contextOf(), path: path ?? '.' })
    })
  extension
    .command('pack <path>')
    .option('--format <format>', 'zip|tgz', 'zip')
    .option('--out <file>', 'output file')
    .action(async (path: string, options: { format: string; out?: string }) => {
      await runCommand('extension-pack', { ...contextOf(), path, format: options.format, out: options.out })
    })
  extension.command('list').action(async () => runCommand('extension-list', contextOf()))
  extension
    .command('inspect <id>')
    .option('--version <version>')
    .action(async (id: string, options: { version?: string }) => {
      await runCommand('extension-inspect', { ...contextOf(), id, version: options.version })
    })
  extension
    .command('enable <id>')
    .option('--version <version>')
    .option('--target <target>', 'admin|portal|standalone|all', 'all')
    .action(async (id: string, options: { version?: string; target: string }) => {
      await runCommand('extension-enable', { ...contextOf(), id, version: options.version, target: options.target })
    })
  extension
    .command('disable <id>')
    .option('--target <target>', 'admin|portal|standalone', 'portal')
    .action(async (id: string, options: { target: string }) => {
      await runCommand('extension-disable', { ...contextOf(), id, target: options.target })
    })
  extension
    .command('upgrade <id>')
    .option('--source <source>', 'archive, directory, Git or npm source')
    .option('--version <version>')
    .option('--target <target>', 'admin|portal|standalone', 'portal')
    .option('--ref <ref>', 'Git ref/commit')
    .option('--git-host <hosts>', 'comma-separated allowed Git hosts')
    .action(async (id: string, options: { source?: string; version?: string; target: string; ref?: string; gitHost?: string }) => {
      await runCommand('extension-upgrade', { ...contextOf(), id, source: options.source, version: options.version, target: options.target, ref: options.ref, gitHosts: options.gitHost })
    })
  extension
    .command('uninstall <id>')
    .option('--version <version>')
    .action(async (id: string, options: { version?: string }) => {
      await runCommand('extension-uninstall', { ...contextOf(), id, version: options.version })
    })
  extension
    .command('plan')
    .option('--out <file>')
    .option('--target <target>', 'admin|portal|standalone', 'portal')
    .action(async (options: { out?: string; target: string }) => {
      await runCommand('extension-plan', { ...contextOf(), out: options.out, target: options.target })
    })
  extension.command('apply <plan>').action(async (plan: string) => {
    await runCommand('extension-apply', { ...contextOf(), plan })
  })
  extension.command('link <dir>').option('--target <target>', 'admin|portal|standalone', 'portal').action(async (dir: string, options: { target: string }) => {
    await runCommand('extension-link', { ...contextOf(), dir, target: options.target })
  })

  await program.parseAsync(argv)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = error instanceof CliError ? error.exitCode : 1
  })
}
