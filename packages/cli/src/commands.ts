import { CliError,type CommandContext } from './shared/command-context.js'
import { createApp } from './scaffold/create-app.js'
import { generateExtension } from './scaffold/generate-extension.js'
import { generateDomain } from './scaffold/generate-domain.js'
import { extensionInstall,extensionValidate,extensionExplain,extensionPack,extensionList,extensionInspect,extensionEnable,extensionDisable,extensionUpgrade,extensionUninstall,extensionPlan,extensionApply,extensionLink } from './extensions/commands.js'
import { checkProject,doctor,runTests,dev,build,start,release } from './project/commands.js'
import { dbStatus,dbPlan,dbMigrate,dbGenerate,dbSeed } from './database/commands.js'

/** Dispatch a parsed CLI command to its implementation. */
export async function runCommand(name: string, context: CommandContext): Promise<void> {
  switch (name) {
    case 'create':
      return createApp(context)
    case 'generate-extension':
      return generateExtension(context)
    case 'generate-domain':
      return generateDomain(context)
    case 'check':
      return checkProject(context)
    case 'doctor':
      return doctor(context)
    case 'test':
      return runTests(context)
    case 'dev':
      return dev(context)
    case 'build':
      return build(context)
    case 'release':
      return release(context)
    case 'start':
      return start(context)
    case 'db-status':
      return dbStatus(context)
    case 'db-plan':
      return dbPlan(context)
    case 'db-migrate':
      return dbMigrate(context)
    case 'db-generate':
      return dbGenerate(context)
    case 'db-seed':
      return dbSeed(context)
    case 'extension-install':
      return extensionInstall(context)
    case 'extension-validate':
      return extensionValidate(context)
    case 'extension-explain':
      return extensionExplain(context)
    case 'extension-pack':
      return extensionPack(context)
    case 'extension-list':
      return extensionList(context)
    case 'extension-inspect':
      return extensionInspect(context)
    case 'extension-enable':
      return extensionEnable(context)
    case 'extension-disable':
      return extensionDisable(context)
    case 'extension-upgrade':
      return extensionUpgrade(context)
    case 'extension-uninstall':
      return extensionUninstall(context)
    case 'extension-plan':
      return extensionPlan(context)
    case 'extension-apply':
      return extensionApply(context)
    case 'extension-link':
      return extensionLink(context)
    default:
      throw new CliError(`Unknown command: ${name}`, 2)
  }
}

export { CliError, type CommandContext } from './shared/command-context.js'
