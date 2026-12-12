import { existsSync } from 'node:fs'
import { join,resolve } from 'node:path'
import { stringify as stringifyYaml } from 'yaml'
import { CliError,type CommandContext,emit,rootOf,write } from '../shared/command-context.js'
import { CLI_PACKAGE_VERSION, PACTOR_VERSION } from './create-app.js'
import { extensionFiles, testTemplate, tsconfigClient, tsconfigServer, tsconfigTest } from './extension-templates.js'

export function extensionId(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
  if (!clean) throw new CliError('Extension name must contain at least one letter or number', 2)
  const id = clean.includes('.') ? clean : `example.${clean}`
  const segments = id.split('.')
  if (segments.length < 2 || segments.some((segment) => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(segment))) {
    throw new CliError(`Invalid extension id: ${id}`, 2)
  }
  return id
}

/** Generate a standalone extension or modules/ package skeleton. */
export async function generateExtension(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const rawName = context.name as string
  const id = extensionId(rawName)
  const type = (context.type as string) ?? 'fullstack'
  if (!['backend', 'ui', 'fullstack'].includes(type)) throw new CliError('Invalid extension type', 2)
  const directory = context.dir
    ? resolve(context.cwd, context.dir as string)
    : resolve(root, 'modules', id.split('.').at(-1)!)
  if (existsSync(directory)) throw new CliError(`Extension directory already exists: ${directory}`, 2)
  const targets = ['portal']
  const short = id.split('.').at(-1)!
  const feature = 'record'
  const className = 'Record'
  const resource = `${short}.${feature}:list`
  const apiPath = `/api/${short}/${feature}s`
  const templateInput = { id, short, feature, className, resource, apiPath }

  const manifest = {
    schemaVersion: '1.0',
    id,
    name: id,
    version: '0.1.0',
    publisher: 'example',
    license: 'MIT',
    category: type === 'backend' ? 'domain' : type === 'ui' ? 'ui' : 'fullstack',
    targets,
    compatibility: { comlino: CLI_PACKAGE_VERSION, cordis: '>=4.0.0-rc.0', pactor: PACTOR_VERSION, databases: ['sqlite', 'mysql', 'postgresql'] },
    dependencies: { extensions: {}, optionalExtensions: {} },
    ...(type === 'ui' ? {} : {
      backend: {
        contributions: './dist/server/contributions.js',
        components: { portal: './dist/server/component.js' }
      }
    }),
    // A Pactor module is the package itself: id and package name are the
    // identity chain required by the integration standards, and the module
    // descriptor lives at the package root so `pactor module build` can emit
    // `dist-module/` next to the backend build output.
    ...(type === 'backend' ? {} : {
      frontend: { modules: [{ id, package: id, targets: [...targets] }] }
    }),
    ...(type === 'ui' ? {} : {
      persistence: { namespace: short.replace(/[^a-z0-9_]/g, '_'), migrations: './migrations' },
      configuration: { schema: './config/schema.json', defaults: './config/defaults.yaml' }
    }),
    lifecycle: { activation: 'restart', preserveData: true }
  }
  await write(join(directory, 'extension.yaml'), `${stringifyYaml(manifest)}`)

  const buildScripts = type === 'fullstack'
    ? {
        build: 'pnpm clean && pnpm build:server && pnpm build:client',
        'build:server': 'tsc -p tsconfig.server.json',
        'build:client': 'pactor module build',
        clean: 'rm -rf dist dist-module *.tsbuildinfo'
      }
    : type === 'ui'
      ? { build: 'pactor module build' }
      : { build: 'tsc -p tsconfig.server.json' }
  const typecheck = type === 'backend'
    ? 'tsc -p tsconfig.server.json --noEmit && tsc -p tsconfig.test.json --noEmit'
    : type === 'ui'
      ? 'tsc -p tsconfig.client.json --noEmit && tsc -p tsconfig.test.json --noEmit'
      : 'tsc -p tsconfig.server.json --noEmit && tsc -p tsconfig.client.json --noEmit && tsc -p tsconfig.test.json --noEmit'

  await write(join(directory, 'package.json'), `${JSON.stringify({
    name: id,
    version: '0.1.0',
    private: true,
    type: 'module',
    files: ['dist', 'dist-module', 'extension.yaml', 'resource-catalog.yaml', 'resources', 'README.md'],
    scripts: {
      ...buildScripts,
      test: 'vitest run',
      typecheck
    },
    ...(type === 'backend' ? {} : {
      exports: {
        './manifest': './dist-module/manifest.json',
        './client': './dist-module/client/index.js',
        './styles.css': './dist-module/client/index.css'
      }
    }),
    dependencies: type === 'ui' ? {} : {
      '@comlino/base': CLI_PACKAGE_VERSION,
      '@comlino/core': CLI_PACKAGE_VERSION,
      '@mikro-orm/core': '^7.2.13',
      '@mikro-orm/decorators': '^7.2.13',
      cordis: '4.0.0-rc.14'
    },
    ...(type === 'backend' ? {} : {
      peerDependencies: {
        react: '^19.2.0',
        'react-dom': '^19.2.0'
      }
    }),
    devDependencies: {
      ...(type === 'backend' ? {} : {
        '@pactor-app/cli': PACTOR_VERSION,
        react: '^19.2.0',
        'react-dom': '^19.2.0',
        '@types/react': '^19.3.0',
        '@types/react-dom': '^19.3.0'
      }),
      '@types/node': '^24.0.0',
      typescript: '^5.9.2',
      vitest: '^3.2.4'
    }
  }, null, 2)}\n`)

  if (type !== 'ui') await write(join(directory, 'tsconfig.server.json'), tsconfigServer())
  if (type !== 'backend') await write(join(directory, 'tsconfig.client.json'), tsconfigClient())
  await write(join(directory, 'tsconfig.test.json'), tsconfigTest())

  await write(join(directory, 'README.md'), `# ${id}\n\nBusiness extension generated by Comlino.\n\n${type === 'backend' ? '' : `This package is also the Pactor frontend module: the manifest references it by package\nname, pages live in \`src/pages/\`, and \`pactor module build\` emits \`dist-module/\`.\nAdd the package to the host application's dependencies before enabling the extension.\n\nFrontend page ids are namespaced as \`${id}:<pageId>\`; the generated page is\n\`${id}:${feature}s\` at the module base path \`/${short}\`.\n\n`}\`\`\`bash\npnpm install\npnpm build\n\`\`\`\n`)

  for (const [relative, content] of Object.entries(extensionFiles(templateInput, type as 'backend' | 'ui' | 'fullstack'))) {
    await write(join(directory, relative), content)
  }
  await write(join(directory, 'test', 'extension.test.ts'), testTemplate(templateInput, type as 'backend' | 'ui' | 'fullstack'))
  await write(join(directory, 'public', '.gitkeep'), '')

  if (type !== 'backend') {
    await write(join(directory, 'pactor.module.json'), `${JSON.stringify({
      id,
      name: short,
      basePath: `/${short}`,
      yamlRoot: 'src/pages',
      sitemap: 'sitemap.yaml',
      clientEntry: 'src/client/index.tsx',
      actions: [],
      publicDir: 'public',
      target: 'innospots-web-shell@2',
      access: { default: 'authenticated' },
      tailwind: { enabled: false }
    }, null, 2)}\n`)
  }

  if (type !== 'ui') {
    const display = className
    await write(join(directory, 'resource-catalog.yaml'), `apiVersion: comlino.resources/v1
kind: ResourceCatalog
metadata:
  catalogId: ${id}
  version: 0.1.0
  displayName:
    en: ${display}
    zh-CN: ${display}
domains:
  - key: main
    displayName:
      en: Main
      zh-CN: 主要功能
    modules:
      - key: ${feature}
        displayName:
          en: ${className}
          zh-CN: ${className}
        resources:
          - code: '${resource}'
            displayName:
              en: List ${feature}s
              zh-CN: ${className}列表
            group: view
`)
    // A runnable prebuilt placeholder keeps validate/pack/install useful before
    // the developer runs the real TypeScript build.
    await write(join(directory, 'dist', 'server', 'contributions.js'), `export function contribute(registrar) {
  registrar.resources([
    { code: '${resource}', labelKey: '${id}.record.list', scope: 'tenant', targets: ['portal'] }
  ])
  registrar.messages('${id}', './resources/i18n')
  registrar.migrations('./migrations')
}\n`)
    await write(join(directory, 'dist', 'server', 'component.js'), `export default function component() { return () => {} }\n`)
    await write(join(directory, 'config', 'schema.json'), JSON.stringify({ type: 'object', properties: {}, additionalProperties: true }, null, 2))
    await write(join(directory, 'config', 'defaults.yaml'), `{}\n`)
    for (const dialect of ['sqlite', 'mysql', 'postgresql']) {
      await write(join(directory, 'migrations', dialect, 'README.md'), `Place dialect-specific SQL migrations here. Logical ids are shared across dialects.\n`)
    }
  }
  await emit(context, { created: directory, id, type }, `Generated ${type} extension ${id} at ${directory}`)
}
