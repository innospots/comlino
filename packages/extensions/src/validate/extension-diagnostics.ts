/**
 * Extension preflight diagnostics.
 *
 * Treats manifest, file references, package metadata and configuration defaults as
 * a single validation report. No side effects; suitable for CLI validate --json.
 */
import { validateExtensionDirectory } from '../manifest/index.js'

/** Preflight diagnostic with stable code and severity. */
export interface DoctorIssue {
  code: string
  message: string
  severity: 'error' | 'warning'
}

/**
 * Extension preflight diagnostics: manifest, files, package metadata and
 * configuration defaults. No side effects; safe for CLI `validate --json`.
 */
export async function diagnoseExtension(directory: string): Promise<{
  valid: boolean
  issues: DoctorIssue[]
  extensionId?: string
  version?: string
}> {
  try {
    const { manifest, issues, valid } = await validateExtensionDirectory(directory)
    return { valid, issues, extensionId: manifest.id, version: manifest.version }
  } catch (error) {
    return {
      valid: false,
      issues: [{ code: 'MANIFEST', message: (error as Error).message, severity: 'error' }]
    }
  }
}
