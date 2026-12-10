import { CliError } from '../shared/command-context.js'

function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function requireSlug(value: string, field = 'name'): string {
  const result = slug(value)
  if (!result) throw new CliError(`${field} must contain at least one letter or number`, 2)
  return result
}
