import react from '@vitejs/plugin-react'
import { comlinoModules } from '@comlino/ui-modules/vite'
import { defineConfig } from 'vite'

/**
 * Frontend build for one realm.
 *
 * This file lives at the project root because Vite resolves `index.html` there,
 * but the sources belong to the realm: `apps/portal/src/web`. The project has a
 * single `package.json`, so there is one dependency tree and one lockfile.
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
      // No explicit list: the plugin walks up to the workspace root to find
      // `config/extensions.yaml`, so installed + enabled extensions are picked up
      // automatically.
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
