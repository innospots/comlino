#!/usr/bin/env node
/**
 * Executable wrapper: run the built CLI and propagate CliError exit codes.
 */
import { runCli, CliError } from '../dist/index.js'

runCli().catch((error) => {
  // eslint-disable-next-line no-console
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = error instanceof CliError ? error.exitCode : 1
})
