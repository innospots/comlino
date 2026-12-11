import react from '@vitejs/plugin-react'
import { comlinoModules } from '@comlino/ui-modules/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

/** Admin example frontend build: only modules enabled for the admin target. */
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
    dedupe: [
      'react',
      'react-dom',
      'pactor-app',
      '@pactor-app/app',
      '@pactor-app/blocks',
      '@pactor-app/core',
      '@pactor-app/expression',
      '@pactor-app/permission',
      '@pactor-app/resource',
      '@pactor-app/router',
      '@pactor-app/runtime',
      '@pactor-app/schema',
      '@pactor-app/ui'
    ]
  },
  server: {
    port: 8091,
    strictPort: true
  }
})
