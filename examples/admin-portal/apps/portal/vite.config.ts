import react from '@vitejs/plugin-react'
import { comlinoModules } from '@comlino/ui-modules/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

/**
 * Frontend build for one realm.
 *
 * This file lives at the app root because Vite resolves `index.html` there; the
 * sources belong to the realm under `apps/portal/src/web`. The workspace shares
 * one lockfile while each app and module keeps its own package.json.
 *
 * `comlinoModules()` resolves every installed Pactor module at build time and
 * generates `virtual:comlino-modules` — a static import table. Nothing is fetched
 * remotely, and a module whose build output is missing fails the build instead of
 * producing a bundle with a dangling import.
 */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    react(),
    comlinoModules({
      // The workspace keeps one desired state per realm. Point the plugin at the
      // portal file instead of the default `config/extensions.yaml`.
      workspaceRoot: fileURLToPath(new URL('../..', import.meta.url)),
      extensionsFile: fileURLToPath(new URL('../../config/extensions.portal.yaml', import.meta.url)),
      target: 'portal',
      verbose: true
    })
  ],
  build: {
    outDir: 'dist/web',
    emptyOutDir: true,
    sourcemap: true
  },
  resolve: {
    // Packed module client bundles treat react/pactor as external, so the host
    // must guarantee a single instance of each.
    dedupe: ['react', 'react-dom', 'pactor-app', '@pactor-app/app', '@pactor-app/core', '@pactor-app/ui']
  },
  server: {
    port: 8092,
    strictPort: true
  }
})
