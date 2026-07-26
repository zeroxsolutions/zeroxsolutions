/**
 * `@zeroxsolutions/identity` core entry - the provider- and framework-agnostic
 * identity seam. Provider adapters live at `./clerk` and `./firebase`; framework
 * bindings at `./hono`. This entry imports no provider SDK and no framework.
 */
export type { IIdentityProvider } from './core/identity-provider.js';
export type { Principal } from './core/principal.js';
export type { Permission, Role, AccessRequest, AccessDecision } from './core/access.js';
export { Unauthenticated } from './core/unauthenticated.js';
