/**
 * A normalized identity, provider- and framework-agnostic.
 *
 * `authenticate(request)` resolves a `Principal` from a web-standard `Request`; the
 * shape is identical whether the caller authenticated via Clerk, Firebase, or any
 * future adapter. Adapter-specific fields stay reachable through `claims` so a
 * consumer can read provider-specific data without the core knowing them.
 */
export interface Principal {
  /** Verified caller identity (Clerk `userId`, Firebase `uid`). */
  id: string;
  /** Caller email when the provider exposes one on the verified token. */
  email?: string;
  /** Active tenant / organization when the session carries one. */
  orgId?: string;
  /** Roles derived from the provider's session claims. */
  roles: string[];
  /** Permissions derived from the provider's session claims. */
  permissions: string[];
  /** The raw provider claims, untouched - for consumer-side provider-specific reads. */
  claims: Record<string, unknown>;
}
