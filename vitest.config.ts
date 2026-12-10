import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const src = (pkg: string) => fileURLToPath(new URL(`./packages/${pkg}/src`, import.meta.url))

/**
 * Vitest runs against TypeScript sources to keep the feedback loop fast.
 * The published packages compile to `dist/` via `tsc -b tsconfig.build.json`.
 */
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@comlino\/base$/, replacement: `${src('base')}/index.ts` },
      { find: /^@comlino\/base\/(.*)$/, replacement: `${src('base')}/$1.ts` },
      { find: /^@comlino\/core\/entity$/, replacement: `${src('core')}/database/entity.ts` },
      { find: /^@comlino\/core\/repository$/, replacement: `${src('core')}/database/repository.ts` },
      { find: /^@comlino\/core\/id$/, replacement: `${src('core')}/id/index.ts` },
      { find: /^@comlino\/core\/(.*)$/, replacement: `${src('core')}/$1/index.ts` },
      { find: /^@comlino\/core$/, replacement: `${src('core')}/index.ts` },
      { find: /^@comlino\/service\/(.*)$/, replacement: `${src('service')}/$1/index.ts` },
      { find: /^@comlino\/service$/, replacement: `${src('service')}/index.ts` },
      { find: /^@comlino\/console\/(.*)$/, replacement: `${src('console')}/$1/index.ts` },
      { find: /^@comlino\/console$/, replacement: `${src('console')}/index.ts` },
      { find: /^@comlino\/admin$/, replacement: `${src('admin')}/index.ts` },
      { find: /^@comlino\/portal\/persistence$/, replacement: `${src('portal')}/persistence.ts` },
      { find: /^@comlino\/portal$/, replacement: `${src('portal')}/index.ts` },
      { find: /^@comlino\/web\/(.*)$/, replacement: `${src('web')}/$1/index.ts` },
      { find: /^@comlino\/web$/, replacement: `${src('web')}/index.ts` },
      { find: /^@comlino\/extensions\/(.*)$/, replacement: `${src('extensions')}/$1/index.ts` },
      { find: /^@comlino\/extensions$/, replacement: `${src('extensions')}/index.ts` },
      { find: /^@comlino\/ui-modules$/, replacement: `${src('ui-modules')}/index.ts` },
      { find: /^@comlino\/ui-modules\/vite$/, replacement: `${src('ui-modules')}/vite/index.ts` },
      { find: /^@comlino\/ui-modules\/discover$/, replacement: `${src('ui-modules')}/discover.ts` },
      { find: /^@comlino\/ui-modules\/layout$/, replacement: `${src('ui-modules')}/layout/index.ts` },
      { find: /^@comlino\/cli$/, replacement: `${src('cli')}/index.ts` }
    ]
  },
  test: {
    globals: false,
    environment: 'node',
    include: [
      'packages/*/test/**/*.test.ts',
      'tests/**/*.test.ts',
      'examples/*/apps/*/test/**/*.test.ts',
      'examples/*/packages/*/test/**/*.test.ts'
    ],
    exclude: ['**/node_modules/**', '**/dist/**', 'examples/admin-portal/**'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    pool: 'forks',
    poolOptions: { forks: { singleFork: false } }
  },
  esbuild: {
    tsconfigRaw: {
      compilerOptions: {
        experimentalDecorators: true,
        useDefineForClassFields: false,
        target: 'ES2022'
      }
    }
  }
})
