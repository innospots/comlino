/** Proposed framework public contracts for implementation; not an existing SDK. */
export type Realm = 'admin' | 'portal' | 'standalone';
export type Scope = { type:'system' } | { type:'platform' } | { type:'tenant'; tenantId:string }
  | { type:'organization'; tenantId:string; organizationId:string }
  | { type:'workspace'; tenantId:string; workspaceId:string }
  | { type:'project'; tenantId:string; workspaceId:string; projectId:string };
export type AccessPolicy = { type:'public'|'authenticated' }
  | { type:'resource'; resource:string; scope:Scope['type'] }
  | { type:'service'|'internal'; resource:string };
export interface Principal { readonly id:string; readonly kind:'anonymous'|'user'|'service'|'system'; readonly membershipId?:string }
export interface RequestContext { readonly applicationId:string; readonly realm:Realm; readonly requestId:string; readonly traceId:string; readonly principal:Principal; readonly scope:Scope; readonly locale:string; readonly timezone:string }
export type Predicate = { field:string; op:'eq'|'in'; values:ReadonlyArray<string|number|boolean> } | { op:'and'|'or'; children:ReadonlyArray<Predicate> };
declare const authorized: unique symbol;
export interface AuthorizationContext extends RequestContext { readonly [authorized]:true; readonly resource:string; readonly policyVersion:string; readonly rowPredicate:Predicate; readonly fields:Readonly<Record<string,'omit'|'mask'|'read'>> }
export interface StatusCode { readonly code:string; readonly httpStatus:number; readonly messageKey:string; readonly retryable?:boolean }
export class ComlinoError extends Error { constructor(readonly status:StatusCode,readonly args:Readonly<Record<string,unknown>>={},options?:ErrorOptions){super(status.code,options);} }
export interface PageQuery { page:number; pageSize:number; sort?:ReadonlyArray<{field:string;direction:'asc'|'desc'}> }
export interface PageResult<T> { items:T[]; total:number; page:number; pageSize:number }
export type Result<T> = {success:true;code:'OK';data:T;requestId:string}|{success:false;code:string;message:string;requestId:string;details?:ReadonlyArray<{field:string;code:string;message:string}>};
export interface ResourceDefinition { code:string; labelKey:string; scope:Scope['type']; targets:readonly Realm[] }
export interface ContributionRegistrar { entities(definitions:readonly object[]):void; migrations(directory:string):void; resources(definitions:readonly ResourceDefinition[]):void; statusCodes(definitions:readonly StatusCode[]):void; messages(namespace:string,directory:string):void; settings(definitions:readonly object[]):void; dictionaries(definitions:readonly object[]):void; modules(references:readonly object[]):void }
export interface RouteDefinition<Q=unknown,B=unknown,P=unknown,R=unknown> { id:string; method:'GET'|'POST'|'PUT'|'PATCH'|'DELETE'; path:string; access:AccessPolicy; schema:Readonly<Record<string,unknown>>; audit?:{action:string;resource:string;descriptionKey?:string;targetId?:string;captureFields?:readonly string[];recordFailure?:boolean}; responseMode?:'result'|'native'|'stream'; handler(request:{context:RequestContext;authorization?:AuthorizationContext;query:Q;body:B;params:P;signal:AbortSignal}):Promise<R>|R }
export interface ApiRegistry { register<Q,B,P,R>(definition:RouteDefinition<Q,B,P,R>):void }
// Implementation must issue the branded context internally and check authorization at runtime;
// TypeScript branding alone is not an enforceable security boundary.
