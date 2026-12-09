import react from '@vitejs/plugin-react'
import { comlinoModules } from '@comlino/ui-modules/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

/**
 * Workspace Portal frontend build. Extension state is at the example root.
 */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    react(),
    comlinoModules({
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
    dedupe: ['react', 'react-dom', 'pactor-app', '@pactor-app/app', '@pactor-app/core', '@pactor-app/ui']
  },
  server: {
    port: 8094,
    strictPort: true
  }
})
