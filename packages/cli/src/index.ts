/**
 * Comlino CLI public entry.
 *
 * Exposes the programmatic command dispatcher and normalized command context.
 */
export { runCli } from './bin.js'
export { runCommand, CliError } from './commands.js'
export type { CommandContext } from './commands.js'
