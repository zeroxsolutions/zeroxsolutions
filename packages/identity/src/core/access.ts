import type { Principal } from './principal.js';

/**
 * A permission or role string normalized to plain strings so any provider's
 * vocabulary (Clerk `org:feature:action`, Firebase custom claims) fits one shape.
 */
export type Permission = string;

/** Role string (Clerk `org:admin`, Firebase custom claim role). */
export type Role = string;

/**
 * The authorization question handed to a provider's `authorize`.
 *
 * Exactly one of `permission` / `role` SHOULD be set; setting neither asks
 * "is this principal authenticated?", which is always true at this stage.
 */
export interface AccessRequest {
  /** The resolved caller the decision is about. */
  principal: Principal;
  /** Optional permission to check against the provider's claim set. */
  permission?: Permission;
  /** Optional role to check against the provider's claim set. */
  role?: Role;
}

/**
 * The provider's authorization decision. `reason` is provider-supplied and safe
 * to surface as the wire `detail` on a 403.
 */
export interface AccessDecision {
  allowed: boolean;
  reason?: string;
}
