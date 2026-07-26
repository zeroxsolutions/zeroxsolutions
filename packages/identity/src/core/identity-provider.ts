import type { AccessRequest, AccessDecision } from './access.js';
import type { Principal } from './principal.js';

/**
 * Provider- and framework-agnostic identity seam. A provider adapter implements
 * this against its SDK; a framework binding injects an `IIdentityProvider` and
 * resolves a `Principal` from a web-standard `Request`.
 *
 * `authenticate` resolves a normalized `Principal` or raises {@link Unauthenticated};
 * `authorize` delegates the permission/role check to the provider's claim set and
 * returns an {@link AccessDecision}. Core holds no policy, ownership, or attribute
 * logic - both methods are pure delegation.
 */
export interface IIdentityProvider {
  /** Verify the request's token and resolve the normalized caller identity. */
  authenticate(request: Request): Promise<Principal>;
  /** Delegate a permission/role check to the provider's claim set. */
  authorize(request: AccessRequest): Promise<AccessDecision>;
}
