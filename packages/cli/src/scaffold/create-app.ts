import { cpSync, existsSync } from 'node:fs'
import { mkdir, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CliError, type CommandContext, emit, write, CLI_VERSION } from '../shared/command-context.js'
import { requireSlug } from './name.js'

export const CLI_PACKAGE_VERSION = `^${CLI_VERSION}`
export const PACTOR_VERSION = '^1.76.0'

const SIMPLE_APP_TEMPLATE = (realm: 'admin' | 'portal', name: string) => `import { fileURLToPath } from 'node:url'
import { bootstrapApplication } from '@comlino/core'

const root = fileURLToPath(new URL('../..', import.meta.url))

async function main(): Promise<void> {
  const app = await bootstrapApplication({
    root,
    target: '${realm}',
    components: [{ id: 'app.hello', apply: () => undefined }],
    core: {
      security: {
        keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
        authKeyRef: '${realm.toUpperCase()}_AUTH_KEY'
      }
    }
  })
  await app.start()
  console.log('${name} ${realm} ready')
  const shutdown = async (): Promise<void> => {
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(error.message)
  process.exit(1)
})
`

function serverAppTemplate(realm: 'admin' | 'portal', preset: 'admin' | 'portal' | 'console', name: string): string {
  const isAdmin = preset === 'admin'
  const presetPackage = isAdmin ? 'admin' : 'portal'
  const presetFactory = isAdmin ? 'createAdminPreset' : 'createPortalPreset'
  const presetType = isAdmin ? 'AdminPresetOptions' : 'PortalPresetOptions'
  const target = realm
  return `import { cpSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ${presetFactory}, type ${presetType} } from '@comlino/${presetPackage}'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { loadDeployment, loadPackageResourceCatalogs } from '@comlino/extensions'

/** Application root, independent of the process working directory. */
export const appRoot = fileURLToPath(new URL('../..', import.meta.url))

export interface AppOptions {
  listen?: boolean
  serveClient?: boolean
  createSchema?: boolean
  middleware?: ${presetType}['middleware']
}

/** Compose the generated ${realm} realm shell. */
export async function createApp(options: AppOptions = {}): Promise<ComlinoApplication> {
  const config = await loadApplicationConfig({ root: appRoot })
  const deployment = await loadDeployment({
    root: appRoot,
    target: '${target}',
    database: config.database?.driver ?? 'sqlite',
    frameworkVersion: '${CLI_VERSION}',
    allowUnsigned: config.application.profile !== 'prod',
    ...(config.extensionsRoot !== undefined ? { storeRoot: config.extensionsRoot } : {}),
    ...(config.extensionsFile !== undefined ? { desiredPath: config.extensionsFile } : {}),
    ...(config.lockFile !== undefined ? { lockPath: config.lockFile } : {}),
    verifyLock: config.application.profile === 'prod'
  })

  const clientRoot = config.web?.clientRoot
  if (options.serveClient === true) {
    if (clientRoot === undefined) throw new Error('serveClient requires web.clientRoot')
    if (!existsSync(join(clientRoot, 'index.html'))) throw new Error('Client bundle missing; run "comlino build"')
  }
  const { catalogs: resourceCatalogs } = await loadPackageResourceCatalogs({ root: appRoot, includeDependencies: true })
  const preset = ${presetFactory}({
    applicationId: config.application.id,
    resourceCatalogs,
    listen: options.listen ?? true,
    ...(deployment.moduleDigests !== undefined ? { moduleDigests: deployment.moduleDigests } : {}),
    ...(options.serveClient === true && clientRoot !== undefined
      ? { static: { root: clientRoot, spa: true, index: 'index.html' } }
      : {}),
    ...(options.middleware !== undefined ? { middleware: options.middleware } : {})
  })

  return new ComlinoApplication({
    applicationId: config.application.id,
    realm: '${realm}',
    target: '${target}',
    config: new ConfigService(config, appRoot),
    sources: [preset.source, ...deployment.sources],
    components: [...preset.components, ...deployment.components],
    core: {
      database: {
        createSchema: options.createSchema ?? config.application.profile === 'dev',
        entities: preset.entities
      },
      security: {
        keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
        authKeyRef: '${realm.toUpperCase()}_AUTH_KEY'
      }
    }
  })
}
`
}

const SERVER_MAIN_TEMPLATE = `import { createApp } from './app.js'

async function main(): Promise<void> {
  const app = await createApp({ serveClient: true })
  await app.start()
  console.log(process.env.COMLINO_PROFILE === 'prod' ? 'production server ready' : 'development server ready')
  const shutdown = async (): Promise<void> => {
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(error.message)
  process.exit(1)
})
`

const SERVER_DEV_TEMPLATE = `import { createServer } from 'vite'
import { join } from 'node:path'
import { createApp, appRoot } from './app.js'

type Next = (error?: unknown) => void
type Middleware = (request: unknown, response: unknown, next: Next) => void

async function main(): Promise<void> {
  let viteMiddleware: Middleware | undefined
  const delegate: Middleware = (request, response, next) => {
    if (!viteMiddleware) return next()
    viteMiddleware(request, response, next)
  }
  const app = await createApp({ middleware: [delegate] })
  await app.start()

  const http = app.ctx.get('http') as { httpServer: import('node:http').Server }
  const vite = await createServer({
    root: appRoot,
    configFile: join(appRoot, 'vite.config.ts'),
    appType: 'spa',
    server: {
      middlewareMode: true,
      ws: { server: http.httpServer },
      host: '127.0.0.1'
    }
  })
  viteMiddleware = vite.middlewares as unknown as Middleware
  const config = (app.ctx.get('config') as { config: { server?: { host: string; port: number } } }).config
  console.log(\`Dev server: http://\${config.server?.host ?? '127.0.0.1'}:\${config.server?.port ?? 8080}\`)

  const shutdown = async (): Promise<void> => {
    await vite.close().catch(() => undefined)
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(error.message)
  process.exit(1)
})
`

const CLIENT_MAIN_TEMPLATE = `import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@pactor-app/ui/styles.css'
import '@pactor-app/blocks/styles.css'
import { loadRuntimeCookieNames } from '@comlino/ui-modules'
import './styles.css'
import { App } from './App.js'

void loadRuntimeCookieNames().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
})
`

const CLIENT_APP_TEMPLATE = `import React, { useMemo, type ComponentProps } from 'react'
import { SitemapApp } from '@pactor-app/app'
import { Login } from '@pactor-app/blocks'
import { moduleExtensions } from 'virtual:comlino-modules'
import { mergeModuleExtensions } from '@comlino/ui-modules'
import { createComlinoHttpAdapter } from './http-adapter.js'

type SitemapProps = ComponentProps<typeof SitemapApp>
type AppComponent = NonNullable<SitemapProps['components']>[string]
type AppAction = NonNullable<SitemapProps['actions']>[string]
const httpAdapter = createComlinoHttpAdapter()

export function App() {
  const merged = useMemo(
    () => mergeModuleExtensions<AppComponent, AppAction>(moduleExtensions),
    []
  )
  const components = useMemo(
    () => ({ ...merged.components, Login }),
    [merged.components]
  )
  return (
    <SitemapApp
      sources={['/api/sitemap']}
      pageEndpoint={(pageId: string) => \`/api/pages/\${pageId}\`}
      httpAdapter={httpAdapter}
      locale="zh-CN"
      defaultLocale="zh-CN"
      loading={<div className="comlino-loading">加载中…</div>}
      renderNotFound={(path) => <div className="comlino-not-found">页面不存在：{path}</div>}
      renderError={(error) => <div className="comlino-error">加载失败：{error.message}</div>}
      components={components}
      actions={merged.actions}
      messages={merged.messages}
    />
  )
}
`

const HTTP_ADAPTER_TEMPLATE = `import type { PactorHttpHooks } from '@pactor-app/app'
import { withCsrfHeader } from '@comlino/ui-modules'

interface ComlinoEnvelope {
  success?: unknown
  code?: unknown
  data?: unknown
  message?: unknown
}

function isComlinoEnvelope(value: unknown): value is ComlinoEnvelope & { success: boolean } {
  return typeof value === 'object' && value !== null && typeof (value as ComlinoEnvelope).success === 'boolean'
}

export function createComlinoHttpAdapter(): PactorHttpHooks {
  return {
    request<T extends { headers?: Record<string, string> }>(config: T): T {
      return withCsrfHeader(config)
    },
    response(data) {
      if (!isComlinoEnvelope(data)) return data
      if (data.success) return data.data
      const message = typeof data.message === 'string' && data.message.trim() ? data.message : '请求失败'
      const code = typeof data.code === 'string' ? data.code : 'UNKNOWN'
      throw new Error(\`\${message} (\${code})\`)
    }
  }
}
`

const WEB_ENV_TEMPLATE = `/// <reference types="vite/client" />

declare module 'virtual:comlino-modules' {
  import type { ModuleExtensionBundle } from '@comlino/ui-modules'
  export const moduleExtensions: Record<string, ModuleExtensionBundle>
}
`

const VITE_CONFIG_TEMPLATE = (realm: 'admin' | 'portal') => `import react from '@vitejs/plugin-react'
import { comlinoModules } from '@comlino/ui-modules/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    react(),
    comlinoModules({
      workspaceRoot: fileURLToPath(new URL('../..', import.meta.url)),
      extensionsFile: fileURLToPath(new URL('../../config/extensions.yaml', import.meta.url)),
      target: '${realm}',
      verbose: true
    })
  ],
  build: { outDir: 'dist/web', emptyOutDir: true, sourcemap: true },
  resolve: {
    dedupe: ['react', 'react-dom', 'pactor-app', '@pactor-app/app', '@pactor-app/blocks', '@pactor-app/core', '@pactor-app/runtime', '@pactor-app/ui']
  }
})
`

const ADMIN_LAYOUT_TEMPLATE = `dsl: '1.0'
state:
  railCollapsed: false
body:
  type: Layout
  props:
    className: comlino-shell-root
  children:
    - type: Sider
      props:
        width: 220
        collapsedWidth: 64
        collapsible: true
        collapsed: \${state.railCollapsed}
      events:
        onCollapse:
          - action: setState
            params:
              railCollapsed: \${event}
      children:
        - type: SitemapMenu
          props:
            items: \${data.session.menus}
          events:
            onSelect:
              - action: navigate
                params:
                  to: \${event}
    - type: Content
      props:
        className: comlino-shell-content
      children:
        - type: PageOutlet
`

const LOGIN_LAYOUT_TEMPLATE = `dsl: '1.0'
body:
  type: PageOutlet
`

const LOGIN_PAGE_TEMPLATE = (id: string, title: string) => `dsl: '1.0'
page:
  id: ${id}
  title: ${title}
access:
  type: public
state:
  loginFailed: false
body:
  type: Login
  props:
    layout: backdrop
    brandSide: left
    decor: true
    brand:
      name: ${title}
      title: 登录
      description: 使用账号登录进入工作区。
    title: 欢迎回来
    subtitle: 请输入账号与密码
    usernameLabel: 用户名
    usernamePlaceholder: 请输入用户名
    passwordLabel: 密码
    passwordPlaceholder: 请输入密码
    submitText: 登 录
    errorMessage: 用户名或密码错误
    errorVisible: \${state.loginFailed}
    footer: Comlino
  events:
    onSubmit:
      - action: setState
        params:
          loginFailed: false
      - id: loginResult
        action: request
        params:
          method: POST
          url: /api/auth/login
          body:
            username: \${event.username}
            password: \${event.password}
      - action: setState
        condition: \${actions.loginResult == null || actions.loginResult.token == null}
        params:
          loginFailed: true
      - action: if
        params:
          condition: \${actions.loginResult != null && actions.loginResult.token != null}
          then:
            - action: app.reload
              params:
                to: /
`

const SITEMAP_TEMPLATE = (appId: string) => `pages:
  - id: ${appId}-home
    path: /
    title: Home
  - id: ${appId}-login
    path: /login
    title: Login
menus:
  - id: home
    type: page
    pageId: ${appId}-home
    title: 首页
    icon: workspace
    order: 1
  - id: login
    type: page
    pageId: ${appId}-login
    path: /login
    title: 登录
    layout: login
    hidden: true
  - { id: error-404, type: page, pageId: comlino.error.404, title: 页面不存在, hidden: true }
  - { id: error-forbidden, type: page, pageId: comlino.error.forbidden, title: 无权访问, hidden: true }
  - { id: error-internal, type: page, pageId: comlino.error.internal, title: 系统错误, hidden: true }
`

const CLIENT_TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "strict": true,
    "jsx": "react-jsx",
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["vite/client", "node"]
  },
  "include": ["src/web/**/*.ts", "src/web/**/*.tsx", "vite.config.ts"]
}
`

const SERVER_TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "outDir": "dist/server",
    "rootDir": "src/server",
    "declaration": false,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["src/server/**/*.ts"]
}
`

function baseConfig(name: string, realm: 'admin' | 'portal', port: number, preset: string): string {
  const web = ['minimal', 'service'].includes(preset)
    ? ''
    : `web:
  enabled: true
  resourceRoot: ./src/server/yaml
  publicRoot: ./public
  clientRoot: ./dist/web
  defaultLayout: admin
  loginPath: /login
  modules: ${JSON.stringify(realm === 'admin' ? ['@comlino/ui-admin', '@comlino/ui-shared'] : ['@comlino/ui-portal', '@comlino/ui-shared'])}
`
  return `schemaVersion: '1.0'
application:
  id: ${name}
  realm: ${realm}
  defaultLocale: zh-CN
  timezone: UTC
server:
  host: 127.0.0.1
  port: ${port}
  cors:
    enabled: false
    origins: []
    credentials: false
  trustedProxies: []
${web}logging:
  format: json
security:
  defaultPolicy: deny
  requireAccessDeclaration: true
  csrf: true
  cookie: {httpOnly: true, sameSite: lax}
  keyProvider: {type: environment, reference: COMLINO_MASTER_KEY}
  authKeyRef: ${realm.toUpperCase()}_AUTH_KEY
  masking: true
extensionsFile: ../../config/extensions.yaml
lockFile: ../../config/extensions.lock.yaml
`
}

function profileConfig(realm: 'admin' | 'portal', preset: string, profile: 'dev' | 'prod'): string {
  const production = profile === 'prod'
  const database = ['minimal', 'service'].includes(preset)
    ? ''
    : production
      ? `database:
  driver: mysql
  connection:
    host: \${DB_HOST}
    port: 3306
    database: \${DB_NAME}
    user: \${DB_USER}
    password: \${DB_PASSWORD}
    tls: true
  pool:
    max: 20
    idleTimeoutMs: 30000
    connectTimeoutMs: 10000
`
      : `database:
  driver: sqlite
  connection:
    filename: ../../data/application.db
  options:
    journalMode: WAL
    busyTimeoutMs: 5000
`
  const web = ['minimal', 'service'].includes(preset)
    ? ''
    : `web:
  mode: ${production ? 'production' : 'development'}
  hmr: ${production ? 'false' : 'true'}
`
  return `application:
  profile: ${profile}
server:
  host: ${production ? '0.0.0.0' : '127.0.0.1'}
logging:
  level: ${production ? 'info' : 'debug'}
security:
  cookie: {secure: ${production}}
${database}${web}`
}

function appPackageJson(appId: string, realm: 'admin' | 'portal', needsWeb: boolean): string {
  const presetPackage = realm === 'admin' ? '@comlino/admin' : '@comlino/portal'
  return `${JSON.stringify({
    name: `${appId}-${realm}`,
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'comlino dev',
      build: 'comlino build',
      start: 'comlino start',
      typecheck: needsWeb
        ? 'tsc -p tsconfig.json --noEmit && tsc -p tsconfig.server.json --noEmit'
        : 'tsc -p tsconfig.server.json --noEmit'
    },
    dependencies: {
      '@comlino/core': CLI_PACKAGE_VERSION,
      [presetPackage]: CLI_PACKAGE_VERSION,
      ...(needsWeb ? {
        '@comlino/extensions': CLI_PACKAGE_VERSION,
        '@comlino/ui-modules': CLI_PACKAGE_VERSION,
        '@comlino/ui-shared': CLI_PACKAGE_VERSION,
        [`@comlino/ui-${realm}`]: CLI_PACKAGE_VERSION,
        '@pactor-app/app': PACTOR_VERSION,
        '@pactor-app/blocks': PACTOR_VERSION,
        '@pactor-app/ui': PACTOR_VERSION,
        react: '^19.2.0',
        'react-dom': '^19.2.0'
      } : {})
    },
    devDependencies: {
      '@comlino/cli': CLI_PACKAGE_VERSION,
      '@types/node': '^24.0.0',
      ...(needsWeb ? {
        '@types/react': '^19.3.0',
        '@types/react-dom': '^19.3.0',
        '@vitejs/plugin-react': '^6.3.1',
        vite: '^8.4.1'
      } : {}),
      tsx: '^4.20.0',
      typescript: '^5.9.2',
      vitest: '^3.2.4'
    }
  }, null, 2)}\n`
}

/** Create a project from a preset and write config/runtime shells. */
export async function createApp(context: CommandContext): Promise<void> {
  const name = String(context.name ?? '').trim()
  if (!name) throw new CliError('Application name is required', 2)
  const preset = (context.preset as string) ?? 'minimal'
  if (!['minimal', 'service', 'console', 'portal', 'admin-portal'].includes(preset)) {
    throw new CliError(`Unknown preset: ${preset}`, 2)
  }
  const appId = requireSlug(name, 'application name')
  const root = context.dir ? resolve(context.cwd, context.dir as string) : resolve(context.cwd, appId)
  if (existsSync(root)) {
    const entries = await readdir(root)
    if (entries.length > 0) throw new CliError(`Target directory is not empty: ${root}`, 2)
  }
  await mkdir(root, { recursive: true })
  const needsAdmin = preset === 'admin-portal'
  const needsPortal = ['portal', 'admin-portal'].includes(preset) || preset === 'console'
  const needsWeb = needsPortal || needsAdmin
  const apps: Array<{ realm: 'admin' | 'portal'; port: number }> = []
  if (needsAdmin) apps.push({ realm: 'admin', port: 8081 })
  if (needsPortal || apps.length === 0) apps.push({ realm: 'portal', port: needsAdmin ? 8082 : 8080 })

  await write(
    join(root, 'package.json'),
    `${JSON.stringify({
      name: appId,
      version: '0.1.0',
      private: true,
      type: 'module',
      scripts: {
        dev: 'comlino dev',
        build: 'comlino build',
        start: 'comlino start',
        check: 'comlino check',
        test: 'vitest run --passWithNoTests',
        typecheck: 'pnpm -r typecheck'
      },
      dependencies: { '@comlino/core': CLI_PACKAGE_VERSION },
      devDependencies: { '@comlino/cli': CLI_PACKAGE_VERSION, tsx: '^4.20.0', typescript: '^5.9.2', vitest: '^3.2.4' }
    }, null, 2)}\n`
  )
  await write(join(root, 'pnpm-workspace.yaml'), `packages:\n  - apps/*\n  - modules/*\n`)
  await write(join(root, 'config', 'extensions.yaml'), `schemaVersion: '1.0'\nextensions: {}\n`)
  await write(join(root, 'config', 'extensions.lock.yaml'), `schemaVersion: '1.0'\nrevision: initial\nextensions: []\n`)
  await write(join(root, '.env.example'), `COMLINO_MASTER_KEY=replace-with-base64-32-bytes
ADMIN_AUTH_KEY=replace-with-base64-32-bytes
PORTAL_AUTH_KEY=replace-with-base64-32-bytes
# production database (application.prod.yaml)
DB_HOST=127.0.0.1
DB_NAME=comlino
DB_USER=comlino
DB_PASSWORD=replace-with-strong-password
`)
  await write(join(root, '.gitignore'), `node_modules/\ndist/\nrelease/\ndata/\nextensions/\n.env\n`)
  await write(join(root, 'data', '.gitkeep'), '')
  await write(join(root, 'database', 'seed', '.gitkeep'), '')
  const databaseTemplates = fileURLToPath(new URL('../../templates/database', import.meta.url))
  if (!existsSync(databaseTemplates)) {
    throw new CliError('CLI database schema templates are missing; reinstall @comlino/cli', 1)
  }
  cpSync(databaseTemplates, join(root, 'database', 'schema'), { recursive: true })

  for (const app of apps) {
    const appDir = join(root, 'apps', app.realm)
    const presetForApp: 'admin' | 'portal' | 'console' | 'service' | 'minimal' =
      preset === 'admin-portal' ? (app.realm === 'admin' ? 'admin' : 'portal')
        : preset === 'console' ? 'console'
          : preset === 'service' ? 'service'
            : preset === 'minimal' ? 'minimal'
              : 'portal'
    await write(join(appDir, 'package.json'), appPackageJson(appId, app.realm, needsWeb))
    await write(join(appDir, 'config', 'application.yaml'), baseConfig(appId, app.realm, app.port, preset))
    await write(join(appDir, 'config', 'application.dev.yaml'), profileConfig(app.realm, preset, 'dev'))
    await write(join(appDir, 'config', 'application.prod.yaml'), profileConfig(app.realm, preset, 'prod'))

    if (needsWeb) {
      await write(join(appDir, 'src', 'server', 'app.ts'), serverAppTemplate(app.realm, presetForApp as 'admin' | 'portal' | 'console', appId))
      await write(join(appDir, 'src', 'server', 'main.ts'), SERVER_MAIN_TEMPLATE)
      await write(join(appDir, 'src', 'server', 'dev.ts'), SERVER_DEV_TEMPLATE)
      await write(join(appDir, 'src', 'server', 'yaml', 'pages', 'home.page.yaml'), homePage(`${appId}-home`))
      await write(join(appDir, 'src', 'server', 'yaml', 'pages', 'login.page.yaml'), LOGIN_PAGE_TEMPLATE(`${appId}-login`, `${appId} 登录`))
      await write(join(appDir, 'src', 'server', 'yaml', 'sitemap.yaml'), SITEMAP_TEMPLATE(appId))
      await write(join(appDir, 'src', 'server', 'yaml', 'layouts', 'admin.layout.yaml'), ADMIN_LAYOUT_TEMPLATE)
      await write(join(appDir, 'src', 'server', 'yaml', 'layouts', 'login.layout.yaml'), LOGIN_LAYOUT_TEMPLATE)
      await write(join(appDir, 'src', 'web', 'main.tsx'), CLIENT_MAIN_TEMPLATE)
      await write(join(appDir, 'src', 'web', 'App.tsx'), CLIENT_APP_TEMPLATE)
      await write(join(appDir, 'src', 'web', 'http-adapter.ts'), HTTP_ADAPTER_TEMPLATE)
      await write(join(appDir, 'src', 'web', 'env.d.ts'), WEB_ENV_TEMPLATE)
      await write(join(appDir, 'src', 'web', 'styles.css'), `html,body,#root{height:100%;margin:0}body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f8fafc;color:#0f172a}.comlino-loading,.comlino-error,.comlino-not-found{display:flex;align-items:center;justify-content:center;height:100%;padding:2rem;color:#475569}.comlino-error{color:#b91c1c}\n`)
      await write(join(appDir, 'index.html'), `<!doctype html>\n<html lang="zh-CN"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${appId}</title></head><body><div id="root"></div><script type="module" src="/src/web/main.tsx"></script></body></html>\n`)
      await write(join(appDir, 'vite.config.ts'), VITE_CONFIG_TEMPLATE(app.realm))
      await write(join(appDir, 'tsconfig.json'), CLIENT_TSCONFIG)
      await write(join(appDir, 'tsconfig.server.json'), SERVER_TSCONFIG)
    } else {
      await write(join(appDir, 'src', 'server', 'main.ts'), SIMPLE_APP_TEMPLATE(app.realm, appId))
      await write(join(appDir, 'tsconfig.server.json'), SERVER_TSCONFIG)
    }
    await write(join(appDir, 'public', '.gitkeep'), '')
  }
  await write(join(root, 'README.md'), `# ${name}

Generated by Comlino.

\`\`\`bash
cp .env.example .env
pnpm install
pnpm dev
\`\`\`

## Configuration

- apps/<realm>/config/application.yaml: shared defaults (id, realm, port, web roots,
  security defaults, extension state paths).
- apps/<realm>/config/application.dev.yaml: dev overlay (SQLite, debug logging,
  web.mode development, HMR on, non-secure cookie).
- apps/<realm>/config/application.prod.yaml: prod overlay (MySQL from DB_* env vars,
  info logging, web.mode production, HMR off, secure cookie, 0.0.0.0 bind).

COMLINO_PROFILE selects the overlay (dev default, prod for production).

## Database

Fresh-install DDL and optional seed SQL are copied to:

\`\`\`text
database/schema/<dialect>/{ddl,dml}
database/schema/manifest.json
\`\`\`

Example:

\`\`\`bash
sqlite3 data/application.db < database/schema/sqlite/ddl/001_console_schema.sql
sqlite3 data/application.db < database/schema/sqlite/ddl/002_framework_migration.sql
sqlite3 data/application.db < database/schema/sqlite/dml/001_console_seed.sql   # optional sample seed
\`\`\`

Use the matching mysql or postgresql directory for those dialects. Development may use
comlino db migrate; production DDL must be applied by the migration owner.
`)
  await emit(context, { created: root, apps: apps.map((app) => app.realm) }, `Created ${name} at ${root}`)
}

export function homePage(id: string): string {
  return `dsl: '1.0'
page:
  id: ${id}
  title: Home
body:
  type: Page
  children:
    - type: PageHeader
      props:
        title: Home
        description: Comlino application home.
    - type: Card
      children:
        - type: Text
          props:
            text: Replace this page with the feature entry for your application.
`
}
