import { stat } from 'node:fs/promises';
export interface PactorNode {
    type: string;
    props?: Record<string, unknown>;
    children?: PactorNode[];
    events?: Record<string, unknown>;
}
export interface PactorPage {
    dsl: '1.0';
    page: {
        id: string;
        title?: string;
        [key: string]: unknown;
    };
    body: PactorNode;
    /** Optional server-side page access declaration. */
    access?: {
        type: 'public';
    } | {
        type: 'resource';
        resource: string;
    };
    meta?: Record<string, unknown>;
}
export interface SitemapEntry {
    id: string;
    path: string;
    title?: string;
    resource?: string;
}
export interface LoadedResources {
    pages: Map<string, PactorPage>;
    sitemap: SitemapEntry[];
    layouts: Map<string, unknown>;
    fragments: Map<string, unknown>;
    files: string[];
}
export declare class ResourceValidationError extends Error {
    readonly path?: string | undefined;
    constructor(message: string, path?: string | undefined);
}
/**
 * Pactor-native resource loader. Only server-side YAML is read here; client
 * JavaScript is built/imported separately and is never fetched remotely.
 */
export declare class PactorResourceLoader {
    private readonly options;
    private readonly pages;
    private readonly layouts;
    private readonly fragments;
    private readonly sitemap;
    private readonly modules;
    private readonly roots;
    constructor(options?: {
        allowPagesWithoutSitemap?: boolean;
    });
    load(root: string): Promise<void>;
    private loadAuxiliary;
    /** Register a native Pactor module directory; resources are role-scoped by the app. */
    registerModule(input: {
        id: string;
        root: string;
    }): Promise<void>;
    page(id: string): PactorPage | undefined;
    listPages(): PactorPage[];
    sitemapEntries(): SitemapEntry[];
    layout(id: string): unknown;
    fragment(id: string): unknown;
    listModules(): Array<{
        id: string;
        pages: number;
    }>;
    /** Resolve fragment references (`{type:'Fragment', props:{id}}`) in a page. */
    resolveFragments(page: PactorPage): PactorPage;
}
/** Validate a resource root without retaining state; used by CLI check. */
export declare function validateResourceRoot(root: string): Promise<{
    valid: boolean;
    pages: number;
    errors: string[];
}>;
export { stat };
//# sourceMappingURL=loader.d.ts.map