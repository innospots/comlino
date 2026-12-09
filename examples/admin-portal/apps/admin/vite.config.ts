import react from '@vitejs/plugin-react'
import { comlinoModules } from '@comlino/ui-modules/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

/**
 * Admin realm frontend build.
 *
 * `comlinoModules({ target: 'admin' })` resolves only the modules enabled for
 * the admin target in `config/extensions.yaml`. The profile module is enabled
 * for admin, so its admin page and components are bundled; workbench is
 * portal-only and must not appear here.
 */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    react(),
    comlinoModules({
      workspaceRoot: fileURLToPath(new URL('../..', import.meta.url)),
      extensionsFile: fileURLToPath(new URL('../../config/extensions.admin.yaml', import.meta.url)),
      target: 'admin',
      verbose: true
    })
  ],
  build: {
    outDir: 'dist/web',
    emptyOutDir: true,
    sourcemap: true
  },
  resolve: {
    dedupe: ['react', 'react-dom', 'pactor-app', '@pactor-app/app', '@pactor-app/core', '@pactor-app/ui']
  },
  server: {
    port: 8091,
    strictPort: true
  }
})
