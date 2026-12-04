import { readFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
export class ResourceValidationError extends Error {
    path;
    constructor(message, path) {
        super(message);
        this.path = path;
        this.name = 'ResourceValidationError';
    }
}
function safeRoot(root) {
    return resolve(root);
}
function assertInside(root, path) {
    const absolute = resolve(root, path);
    const rel = relative(root, absolute);
    if (rel.startsWith('..') || resolve(root, path) === root) {
        throw new ResourceValidationError(`Resource path escapes root: ${path}`, path);
    }
    return absolute;
}
function validatePage(value, path) {
    if (!value || typeof value !== 'object')
        throw new ResourceValidationError('Page must be an object', path);
    const page = value;
    if (page.dsl !== '1.0')
        throw new ResourceValidationError('Unsupported Pactor DSL version', path);
    const header = page.page;
    if (!header || typeof header.id !== 'string' || !header.id.trim()) {
        throw new ResourceValidationError('Page requires page.id', path);
    }
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(header.id)) {
        throw new ResourceValidationError('Invalid page id', path);
    }
    const body = page.body;
    if (!body || typeof body !== 'object' || typeof body.type !== 'string') {
        throw new ResourceValidationError('Page requires a body node with type', path);
    }
    validateNode(body, path, 0);
    if (page.access) {
        const access = page.access;
        if (access.type !== 'public' && access.type !== 'resource') {
            throw new ResourceValidationError('Invalid page access declaration', path);
        }
        if (access.type === 'resource' && (typeof access.resource !== 'string' || !access.resource.includes(':'))) {
            throw new ResourceValidationError('Page resource access requires a resource code', path);
        }
    }
    return {
        dsl: '1.0',
        page: { ...header, id: header.id },
        body: body,
        access: page.access,
        meta: page.meta
    };
}
function validateNode(node, path, depth) {
    if (depth > 128)
        throw new ResourceValidationError('Page tree is too deep', path);
    if (typeof node.type !== 'string' || !node.type)
        throw new ResourceValidationError('Node requires type', path);
    const children = node.children;
    if (children !== undefined) {
        if (!Array.isArray(children))
            throw new ResourceValidationError('Node children must be an array', path);
        for (const child of children) {
            if (!child || typeof child !== 'object')
                throw new ResourceValidationError('Child node must be an object', path);
            validateNode(child, path, depth + 1);
        }
    }
    if (node.props !== undefined && (typeof node.props !== 'object' || Array.isArray(node.props))) {
        throw new ResourceValidationError('Node props must be an object', path);
    }
}
async function walkYaml(root, directory, result) {
    const absolute = assertInside(root, directory);
    let entries;
    try {
        entries = await readdir(absolute, { withFileTypes: true });
    }
    catch {
        return;
    }
    for (const entry of entries) {
        const full = join(absolute, entry.name);
        if (entry.isSymbolicLink())
            throw new ResourceValidationError(`Symlink is not allowed in resources: ${full}`, full);
        if (entry.isDirectory())
            await walkYaml(root, full, result);
        else if (entry.isFile() && /\.(ya?ml)$/i.test(entry.name))
            result.push(full);
    }
}
/**
 * Pactor-native resource loader. Only server-side YAML is read here; client
 * JavaScript is built/imported separately and is never fetched remotely.
 */
export class PactorResourceLoader {
    options;
    pages = new Map();
    layouts = new Map();
    fragments = new Map();
    sitemap = [];
    modules = new Map();
    roots = [];
    constructor(options = {}) {
        this.options = options;
    }
    async load(root) {
        const absoluteRoot = safeRoot(root);
        this.roots.push(absoluteRoot);
        const pageDirs = [
            join(absoluteRoot, 'pages'),
            join(absoluteRoot, 'yaml', 'pages'),
            join(absoluteRoot, 'src', 'server', 'yaml', 'pages'),
            join(absoluteRoot, 'module', 'yaml', 'pages')
        ].filter((dir) => existsSync(dir));
        for (const directory of pageDirs) {
            const files = [];
            await walkYaml(absoluteRoot, directory, files);
            for (const file of files.sort()) {
                const parsed = parseYaml(await readFile(file, 'utf8'));
                const page = validatePage(parsed, file);
                if (this.pages.has(page.page.id)) {
                    throw new ResourceValidationError(`Duplicate page id: ${page.page.id}`, file);
                }
                this.pages.set(page.page.id, page);
            }
        }
        const sitemapCandidates = [
            join(absoluteRoot, 'sitemap.yaml'),
            join(absoluteRoot, 'yaml', 'sitemap.yaml'),
            join(absoluteRoot, 'src', 'server', 'yaml', 'sitemap.yaml')
        ];
        const sitemapFile = sitemapCandidates.find((path) => existsSync(path));
        if (sitemapFile) {
            const parsed = parseYaml(await readFile(sitemapFile, 'utf8'));
            const entries = (parsed.pages ?? parsed.entries ?? []);
            for (const entry of entries) {
                if (typeof entry.id !== 'string' || typeof entry.path !== 'string') {
                    throw new ResourceValidationError('Sitemap entry requires id and path', sitemapFile);
                }
                this.sitemap.push({
                    id: entry.id,
                    path: entry.path,
                    title: typeof entry.title === 'string' ? entry.title : undefined,
                    resource: typeof entry.resource === 'string' ? entry.resource : undefined
                });
            }
        }
        else if (this.pages.size > 0) {
            for (const page of this.pages.values()) {
                this.sitemap.push({
                    id: page.page.id,
                    path: typeof page.meta?.path === 'string' ? page.meta.path : `/${page.page.id}`,
                    title: page.page.title
                });
            }
        }
        if (!this.options.allowPagesWithoutSitemap && this.sitemap.length === 0) {
            throw new ResourceValidationError('No sitemap or pages found', absoluteRoot);
        }
        await this.loadAuxiliary(absoluteRoot, 'layouts', this.layouts);
        await this.loadAuxiliary(absoluteRoot, 'fragments', this.fragments);
    }
    async loadAuxiliary(root, name, target) {
        const directories = [join(root, name), join(root, 'yaml', name), join(root, 'src', 'server', 'yaml', name)].filter((dir) => existsSync(dir));
        for (const directory of directories) {
            const files = [];
            await walkYaml(root, directory, files);
            for (const file of files) {
                const parsed = parseYaml(await readFile(file, 'utf8'));
                const record = parsed;
                const id = record?.id ?? relative(directory, file).replace(/\.ya?ml$/i, '');
                if (target.has(id))
                    throw new ResourceValidationError(`Duplicate ${name} id: ${id}`, file);
                target.set(id, parsed);
            }
        }
    }
    /** Register a native Pactor module directory; resources are role-scoped by the app. */
    async registerModule(input) {
        if (this.modules.has(input.id))
            throw new ResourceValidationError(`Duplicate module id: ${input.id}`);
        const root = safeRoot(input.root);
        const pageFiles = [];
        for (const directory of [join(root, 'yaml'), join(root, 'module', 'yaml')]) {
            if (!existsSync(directory))
                continue;
            const files = [];
            await walkYaml(root, directory, files);
            for (const file of files.filter((entry) => /\.page\.ya?ml$/i.test(entry))) {
                const page = validatePage(parseYaml(await readFile(file, 'utf8')), file);
                if (this.pages.has(page.page.id))
                    throw new ResourceValidationError(`Duplicate page id: ${page.page.id}`, file);
                this.pages.set(page.page.id, page);
                pageFiles.push(page.page.id);
            }
        }
        this.modules.set(input.id, { id: input.id, root, pages: pageFiles });
    }
    page(id) {
        return this.pages.get(id);
    }
    listPages() {
        return [...this.pages.values()];
    }
    sitemapEntries() {
        return [...this.sitemap];
    }
    layout(id) {
        return this.layouts.get(id);
    }
    fragment(id) {
        return this.fragments.get(id);
    }
    listModules() {
        return [...this.modules.values()].map((module) => ({ id: module.id, pages: module.pages.length }));
    }
    /** Resolve fragment references (`{type:'Fragment', props:{id}}`) in a page. */
    resolveFragments(page) {
        const resolveNode = (node, depth) => {
            if (depth > 32)
                throw new ResourceValidationError('Fragment recursion limit reached', page.page.id);
            const props = node.props;
            if ((node.type === 'Fragment' || node.type === 'FragmentRef') && props?.id) {
                const fragment = this.fragments.get(props.id);
                if (!fragment)
                    throw new ResourceValidationError(`Unknown fragment: ${props.id}`, page.page.id);
                if (fragment && typeof fragment === 'object' && 'body' in fragment) {
                    return resolveNode(fragment.body, depth + 1);
                }
                return resolveNode(fragment, depth + 1);
            }
            return {
                ...node,
                children: node.children?.map((child) => resolveNode(child, depth + 1))
            };
        };
        return { ...page, body: resolveNode(page.body, 0) };
    }
}
/** Validate a resource root without retaining state; used by CLI check. */
export async function validateResourceRoot(root) {
    const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true });
    try {
        await loader.load(root);
        return { valid: true, pages: loader.listPages().length, errors: [] };
    }
    catch (error) {
        return { valid: false, pages: 0, errors: [error.message] };
    }
}
export { stat };
//# sourceMappingURL=loader.js.map