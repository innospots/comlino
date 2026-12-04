import { PactorResourceLoader } from './pactor/loader.js';
import { WebHostService } from './host/service.js';
/**
 * Web component: loads server-side Pactor resources, registers native runtime
 * routes and resolves menus/permissions through ports implemented by Console.
 * It does not import React or Pactor client code.
 */
export function webComponent(options = {}) {
    return {
        id: 'web.host',
        provides: ['web'],
        inject: ['config', 'i18n', 'api'],
        async apply(ctx) {
            const config = ctx.get('config');
            const root = options.root ?? config.config.web?.resourceRoot;
            if (!root)
                throw new Error('Web component requires a resource root');
            const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true });
            await loader.load(root);
            for (const module of options.modules ?? [])
                await loader.registerModule(module);
            const snapshot = ctx.get('contributions');
            const pageResources = options.pageResources ?? new Map((snapshot?.pages ?? []).map((page) => [page.id, page.resource]));
            const navigation = {
                visible: async (allowed) => {
                    const service = ctx.get('navigation');
                    return service ? service.visible(allowed) : [];
                }
            };
            const permissions = {
                effectiveResourceCodes: async (principal, scope) => {
                    const service = ctx.get('iam');
                    return service ? service.effectiveResourceCodes(principal, scope) : new Set();
                }
            };
            const host = new WebHostService({
                applicationId: config.config.application.id,
                loader,
                pageResources,
                navigation,
                permissions
            });
            const api = ctx.get('api');
            api.register({
                id: 'runtime.bootstrap',
                method: 'GET',
                path: '/api/runtime/bootstrap',
                access: { type: 'public' },
                responseMode: 'native',
                handler: async (request) => host.bootstrap(request.context)
            });
            api.register({
                id: 'runtime.pages.get',
                method: 'GET',
                path: '/api/runtime/pages/:id',
                access: { type: 'public' },
                responseMode: 'native',
                handler: async (request) => host.page(request.params.id, request.context)
            });
            api.register({
                id: 'runtime.sitemap',
                method: 'GET',
                path: '/api/runtime/sitemap',
                access: { type: 'public' },
                responseMode: 'native',
                handler: async (request) => host.sitemap(request.context)
            });
            api.register({
                id: 'runtime.modules',
                method: 'GET',
                path: '/api/runtime/modules',
                access: { type: 'authenticated' },
                responseMode: 'native',
                handler: () => host.modules()
            });
            const dispose = ctx.provide('web', host);
            return () => dispose();
        }
    };
}
//# sourceMappingURL=component.js.map