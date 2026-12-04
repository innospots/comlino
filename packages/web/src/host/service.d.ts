import { type Principal, type RequestContext } from '@comlino/base';
import { PactorResourceLoader, type PactorPage, type SitemapEntry } from '../pactor/loader.js';
export interface NavigationPort {
    visible(allowed: ReadonlySet<string>): Promise<unknown>;
}
export interface PermissionPort {
    effectiveResourceCodes(principal: Principal, scope: RequestContext['scope']): Promise<ReadonlySet<string>>;
}
export interface WebHostOptions {
    applicationId: string;
    loader: PactorResourceLoader;
    /** pageId -> resource code from extension contributions. */
    pageResources?: ReadonlyMap<string, string>;
    navigation?: NavigationPort;
    permissions?: PermissionPort;
}
export interface BootstrapResult {
    app: {
        id: string;
        name?: string;
    };
    user: {
        id: string;
        kind: string;
        displayName?: string;
        anonymous: boolean;
    };
    permissions: string[];
    menus: unknown;
    layout: {
        id: string;
    };
    locale: string;
    timezone: string;
    modules: Array<{
        id: string;
        pages: number;
    }>;
}
/**
 * Pactor-compatible web host. It serves native bootstrap/pages/sitemap data;
 * page authorization is independent from menu visibility and business APIs.
 */
export declare class WebHostService {
    private readonly options;
    constructor(options: WebHostOptions);
    permissions(context: RequestContext): Promise<Set<string>>;
    bootstrap(context: RequestContext): Promise<BootstrapResult>;
    page(id: string, context: RequestContext): Promise<PactorPage>;
    sitemap(context: RequestContext): Promise<SitemapEntry[]>;
    modules(): Array<{
        id: string;
        pages: number;
    }>;
}
//# sourceMappingURL=service.d.ts.map