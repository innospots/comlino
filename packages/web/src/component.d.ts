import type { ComlinoComponentDefinition } from '@comlino/core/runtime';
import { WebHostService } from './host/service.js';
declare module 'cordis' {
    interface Context {
        web: WebHostService;
    }
}
export interface WebComponentOptions {
    /** Server resource roots; defaults to config.web.resourceRoot. */
    root?: string;
    /** Pactor module roots to load (package path + id). */
    modules?: ReadonlyArray<{
        id: string;
        root: string;
    }>;
    /** Override page resource mapping; otherwise contributions.pages are used. */
    pageResources?: ReadonlyMap<string, string>;
}
/**
 * Web component: loads server-side Pactor resources, registers native runtime
 * routes and resolves menus/permissions through ports implemented by Console.
 * It does not import React or Pactor client code.
 */
export declare function webComponent(options?: WebComponentOptions): ComlinoComponentDefinition;
//# sourceMappingURL=component.d.ts.map