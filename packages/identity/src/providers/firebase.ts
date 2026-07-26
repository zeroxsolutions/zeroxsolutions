/**
 * Firebase provider adapter - implements {@link IIdentityProvider} using
 * `firebase-admin/auth`. The SDK is an optional peer; install it explicitly:
 *
 * ```sh
 * pnpm add firebase-admin
 * ```
 *
 * Verified API shape (installed `firebase-admin@14.2.0`):
 * - `getAuth(app?)` from `firebase-admin/auth` returns an `Auth`.
 * - `auth.verifyIdToken(idToken, checkRevoked?)` resolves a `DecodedIdToken`
 *   (`uid: string`, `email?`, `firebase.tenant?`, plus arbitrary custom claims
 *   via `[key: string]: any`). Confirmed in
 *   `lib/auth/base-auth.d.ts` + `lib/auth/token-verifier.d.ts`.
 * - Custom claims are set with `getAuth().setCustomUserClaims(uid, {...})` and
 *   land on every subsequently-issued ID token. By convention this adapter
 *   reads `roles`, `permissions`, `orgId` - override the keys via
 *   {@link FirebaseIdentityProviderOptions} to match your project's claim
 *   contract. Empty claims are valid, not an error: a token with no custom
 *   claims resolves to a `Principal` with empty `roles` / `permissions`.
 *
 * Tenant convention: the default mapping reads `orgId` from the custom claims
 * (the AffiTrack / ZeroXSolutions convention). For Firebase Identity Platform
 * multi-tenancy, switch the `orgIdClaimKey` to read `firebase.tenant` by
 * passing `{ orgIdClaimKey: 'firebase' }` and a sub-claim reader, or use
 * `tenantManager().getAuthForTenant(tenantId)` and inject the resulting
 * `TenantAwareAuth` here - the adapter only calls `verifyIdToken`.
 *
 * `authorize` reads the (already-verified) custom-claim set carried on the
 * `Principal`; Firebase has no built-in `has()`, so the check is plain
 * `Array.includes`.
 */
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import type {
  AccessDecision,
  AccessRequest,
  IIdentityProvider,
  Principal,
} from '../core/index.js';
import { Unauthenticated } from '../core/index.js';

/** Custom-claim key contract - override to match your Firebase project. */
export interface FirebaseIdentityProviderOptions {
  /** Claim key holding `string[]` roles. Default `roles`. */
  rolesClaimKey?: string;
  /** Claim key holding `string[]` permissions. Default `permissions`. */
  permissionsClaimKey?: string;
  /** Claim key holding the org id string. Default `orgId`. */
  orgIdClaimKey?: string;
}

const DEFAULT_FIREBASE_OPTIONS: Required<FirebaseIdentityProviderOptions> = {
  rolesClaimKey: 'roles',
  permissionsClaimKey: 'permissions',
  orgIdClaimKey: 'orgId',
};

/**
 * Firebase implementation of {@link IIdentityProvider}. Accepts an injected
 * `Auth` (the result of `getAuth(app)`) so tests can pass a stub and the
 * consumer owns `initializeApp` lifecycle.
 */
export class FirebaseIdentityProvider implements IIdentityProvider {
  private readonly resolvedOptions: Required<FirebaseIdentityProviderOptions>;

  constructor(
    private readonly auth: Auth,
    options: FirebaseIdentityProviderOptions = {},
  ) {
    this.resolvedOptions = { ...DEFAULT_FIREBASE_OPTIONS, ...options };
  }

  async authenticate(request: Request): Promise<Principal> {
    const token = bearerToken(request);
    if (token === null) {
      throw new Unauthenticated('missing bearer token');
    }

    let decoded: DecodedIdToken;
    try {
      decoded = await this.auth.verifyIdToken(token);
    } catch {
      throw new Unauthenticated('invalid id token');
    }

    const claims = decoded as Record<string, unknown>;
    const { rolesClaimKey, permissionsClaimKey, orgIdClaimKey } = this.resolvedOptions;
    return {
      id: decoded.uid,
      email: decoded.email,
      orgId: readString(claims, orgIdClaimKey),
      roles: readStringArray(claims, rolesClaimKey),
      permissions: readStringArray(claims, permissionsClaimKey),
      claims,
    };
  }

  async authorize(request: AccessRequest): Promise<AccessDecision> {
    return decideFromClaims(request.principal, request.permission, request.role);
  }
}

/** Read roles/permissions off the verified custom claims; Firebase has no `has()`. */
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

function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (header === null) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1] : null;
}

function readString(claims: Record<string, unknown>, key: string): string | undefined {
  const value = claims[key];
  return typeof value === 'string' ? value : undefined;
}

function readStringArray(claims: Record<string, unknown>, key: string): string[] {
  const value = claims[key];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}
