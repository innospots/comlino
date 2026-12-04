import { AuthorizationError, NotFoundError } from '@comlino/base';
/**
 * Pactor-compatible web host. It serves native bootstrap/pages/sitemap data;
 * page authorization is independent from menu visibility and business APIs.
 */
export class WebHostService {
    options;
    constructor(options) {
        this.options = options;
    }
    async permissions(context) {
        if (!this.options.permissions)
            return new Set();
        return new Set(await this.options.permissions.effectiveResourceCodes(context.principal, context.scope));
    }
    async bootstrap(context) {
        const permissions = await this.permissions(context);
        const menus = this.options.navigation ? await this.options.navigation.visible(permissions) : [];
        return {
            app: { id: this.options.applicationId },
            user: {
                id: context.principal.id,
                kind: context.principal.kind,
                displayName: context.principal.displayName,
                anonymous: context.principal.kind === 'anonymous'
            },
            permissions: [...permissions].sort(),
            menus,
            layout: { id: 'default' },
            locale: context.locale,
            timezone: context.timezone,
            modules: this.options.loader.listModules()
        };
    }
    async page(id, context) {
        const page = this.options.loader.page(id);
        if (!page)
            throw new NotFoundError();
        const resource = page.access?.type === 'resource'
            ? page.access.resource
            : this.options.pageResources?.get(id);
        if (resource) {
            if (context.principal.kind === 'anonymous')
                throw new AuthorizationError();
            const permissions = await this.permissions(context);
            if (!permissions.has(resource))
                throw new AuthorizationError();
        }
        else if (page.access?.type !== 'public' && context.principal.kind === 'anonymous') {
            // Pages without an explicit public declaration are private by default.
            throw new AuthorizationError();
        }
        return this.options.loader.resolveFragments(page);
    }
    async sitemap(context) {
        const permissions = await this.permissions(context);
        return this.options.loader
            .sitemapEntries()
            .filter((entry) => !entry.resource || permissions.has(entry.resource));
    }
    modules() {
        return this.options.loader.listModules();
    }
}
//# sourceMappingURL=service.js.map