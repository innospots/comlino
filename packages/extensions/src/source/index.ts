/**
 * Archive and remote source adapters.
 *
 * ZIP/TGZ extraction is sandboxed by path, entry-count, size and compression
 * limits. Git/npm acquisition is pinned and never executes lifecycle scripts.
 */
export * from './archive.js'
export * from './remote.js'
