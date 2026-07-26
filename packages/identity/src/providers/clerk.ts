/**
 * Clerk provider adapter - implements {@link IIdentityProvider} using
 * `@clerk/backend`. The SDK is an optional peer; install it explicitly:
 *
 * ```sh
 * pnpm add @clerk/backend
 * ```
 *
 * Verified API shape (installed `@clerk/backend@3.13.1`):
 * - `createClerkClient({ secretKey, publishableKey, jwtKey })` returns a
 *   `ClerkClient` whose `authenticateRequest(request, options?)` resolves a
 *   `RequestState<SessionTokenType>` (AuthenticatedState | UnauthenticatedState
 *   | HandshakeState). Confirmed in `dist/tokens/request.d.ts` +
 *   `dist/tokens/authStatus.d.ts`.
 * - The authenticated state carries `isAuthenticated: true` and
 *   `toAuth(): SignedInAuthObject`. `toAuth()` is the confirmed accessor from the
 *   `authenticateRequest` result to the `Auth` object - matches design D4.
 * - `SignedInAuthObject` exposes `userId`, `orgId`, `orgRole`, `orgPermissions`,
 *   `sessionClaims: JwtPayload`, and `has: CheckAuthorizationFromSessionClaims`.
 * - The JwtPayload carries `org_id`, `org_role`, `org_permissions`, `org_slug`
 *   when an org is active (`@clerk/shared/dist/types/jwtv2.d.ts`).
 *
 * Divergence from design D4: the design suggests `authorize()` delegates to
 * `auth.has(...)`. We instead read the signed claims directly off the
 * `Principal.claims` the adapter already populated at `authenticate` time.
 * `auth.has()` is itself a claims-only check, so this is equivalent and lets
 * `authorize` stay stateless (no need to cache the `Auth` object across calls
 * or re-authenticate). The claim keys checked (`org_role`, `org_permissions`)
 * are exactly what `has()` reads.
 */
import { createClerkClient, type ClerkClient } from '@clerk/backend';
import type {
  AccessDecision,
  AccessRequest,
  IIdentityProvider,
  Principal,
} from '../core/index.js';
import { Unauthenticated } from '../core/index.js';

/** Options for {@link createClerkIdentityProvider} / the Clerk adapter. */
export interface ClerkIdentityProviderOptions {
  /** Clerk secret key (`CLERK_SECRET_KEY`) - required. */
  secretKey: string;
  /** Clerk publishable key (`CLERK_PUBLISHABLE_KEY`) - required. */
  publishableKey: string;
  /**
   * PEM JWT public key (`CLERK_JWT_KEY`). When set, verification is networkless
   * (no outbound HTTP per request). Revocation may lag - see README.
   */
  jwtKey?: string;
  /** Authorized parties for the session token (frontend origins). */
  authorizedParties?: string[];
}

/** Options carried alongside an injected {@link ClerkClient}. */
export interface ClerkAuthorizeOptions {
  authorizedParties?: string[];
  jwtKey?: string;
}

/**
 * Build a Clerk-backed identity provider. The `ClerkClient` is constructed here
 * so each call site controls its lifetime (typically per-invocation in a worker,
 * mirroring the `db-client-per-invocation` pattern).
 */
export function createClerkIdentityProvider(
  options: ClerkIdentityProviderOptions,
): ClerkIdentityProvider {
  const clerkClient = createClerkClient({
    secretKey: options.secretKey,
    publishableKey: options.publishableKey,
    jwtKey: options.jwtKey,
  });
  return new ClerkIdentityProvider(clerkClient, {
    authorizedParties: options.authorizedParties,
    jwtKey: options.jwtKey,
  });
}

/**
 * Clerk implementation of {@link IIdentityProvider}. Accepts an injected
 * `ClerkClient` (the result of `createClerkClient(...)`) so tests can pass a
 * stub; production code uses {@link createClerkIdentityProvider}.
 */
export class ClerkIdentityProvider implements IIdentityProvider {
  constructor(
    private readonly clerkClient: ClerkClient,
    private readonly options: ClerkAuthorizeOptions = {},
  ) {}

  async authenticate(request: Request): Promise<Principal> {
    const state = await this.clerkClient.authenticateRequest(request, {
      authorizedParties: this.options.authorizedParties,
      jwtKey: this.options.jwtKey,
    });

    // `HandshakeState` (status 'handshake') is also !isAuthenticated and falls
    // through to the Unauthenticated branch - it's a Clerk-internal cross-domain
    // sync signal the binding surfaces as a 401.
    if (!state.isAuthenticated) {
      throw new Unauthenticated(
        state.status === 'signed-out' ? state.reason ?? undefined : undefined,
      );
    }

    const auth = state.toAuth();
    const claims = auth.sessionClaims as Record<string, unknown>;
    return {
      id: auth.userId,
      email: readString(claims, 'email'),
      orgId: auth.orgId,
      roles: auth.orgRole ? [auth.orgRole] : [],
      permissions: auth.orgPermissions ?? [],
      claims,
    };
  }

  async authorize(request: AccessRequest): Promise<AccessDecision> {
    return decideFromClaims(request.principal, request.permission, request.role);
  }
}

/**
 * Read the signed `org_role` / `org_permissions` claims - exactly what Clerk's
 * `has()` reads internally. Stateless; no need to re-authenticate or cache the
 * `Auth` object between `authenticate` and `authorize`.
 */
function decideFromClaims(
  principal: Principal,
  permission: string | undefined,
  role: string | undefined,
): AccessDecision {
  if (permission !== undefined) {
    const allowed = principal.permissions.includes(permission);
    return { allowed, reason: allowed ? undefined : `missing permission: ${permission}` };
  }
  if (role !== undefined) {
    const allowed = principal.roles.includes(role);
    return { allowed, reason: allowed ? undefined : `missing role: ${role}` };
  }
  return { allowed: true };
}

function readString(claims: Record<string, unknown>, key: string): string | undefined {
  const value = claims[key];
  return typeof value === 'string' ? value : undefined;
}
