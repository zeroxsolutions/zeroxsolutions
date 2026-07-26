import { ClerkIdentityProvider, createClerkIdentityProvider } from './clerk.js';
import { Unauthenticated } from '../core/index.js';
import type { AccessRequest, Principal } from '../core/index.js';
import type { ClerkClient } from '@clerk/backend';

/**
 * Build a stub ClerkClient whose `authenticateRequest` returns a hand-rolled
 * `RequestState`. Network-free: no Clerk API call. The shape mirrors the
 * installed `@clerk/backend@3.13.1` types - `isAuthenticated` + `toAuth()`.
 */
function stubClerkClient(state: unknown): ClerkClient {
  return { authenticateRequest: async () => state } as unknown as ClerkClient;
}

const SIGNED_IN_STATE = {
  status: 'signed-in' as const,
  isAuthenticated: true,
  isSignedIn: true,
  toAuth: () => ({
    userId: 'user_42',
    orgId: 'org_7',
    orgRole: 'org:admin' as const,
    orgPermissions: ['org:classes:manage', 'org:students:read'] as const,
    sessionClaims: {
      sub: 'user_42',
      email: 'member@example.com',
      org_id: 'org_7',
      org_role: 'org:admin',
      org_permissions: ['org:classes:manage', 'org:students:read'],
    },
  }),
};

const SIGNED_OUT_STATE = {
  status: 'signed-out' as const,
  isAuthenticated: false,
  isSignedIn: false,
  reason: 'session-token-expired' as const,
  message: 'session token expired',
  toAuth: () => ({ userId: null, orgId: null, orgRole: null, orgPermissions: null }),
};

describe('ClerkIdentityProvider.authenticate', () => {
  it('maps a signed-in Clerk session to a Principal with org claims', async () => {
    const provider = new ClerkIdentityProvider(stubClerkClient(SIGNED_IN_STATE));
    const principal = await provider.authenticate(new Request('https://app.example.com/'));
    expect(principal).toEqual<Principal>({
      id: 'user_42',
      email: 'member@example.com',
      orgId: 'org_7',
      roles: ['org:admin'],
      permissions: ['org:classes:manage', 'org:students:read'],
      claims: expect.objectContaining({ org_id: 'org_7', org_role: 'org:admin' }),
    });
  });

  it('raises Unauthenticated on a signed-out state (defined outcome, not a crash)', async () => {
    const provider = new ClerkIdentityProvider(stubClerkClient(SIGNED_OUT_STATE));
    await expect(provider.authenticate(new Request('https://app.example.com/'))).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });
});

describe('ClerkIdentityProvider.authorize (claim-based, equivalent to auth.has)', () => {
  const principal: Principal = {
    id: 'user_42',
    orgId: 'org_7',
    roles: ['org:admin'],
    permissions: ['org:classes:manage', 'org:students:read'],
    claims: {},
  };

  it('allows when the principal carries the required permission', async () => {
    const provider = new ClerkIdentityProvider(stubClerkClient(SIGNED_IN_STATE));
    const decision = await provider.authorize({ principal, permission: 'org:classes:manage' });
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBeUndefined();
  });

  it('denies with a reason when the permission is missing', async () => {
    const provider = new ClerkIdentityProvider(stubClerkClient(SIGNED_IN_STATE));
    const decision = await provider.authorize({ principal, permission: 'org:billing:manage' });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain('org:billing:manage');
  });

  it('checks roles the same way (org:admin present -> allow)', async () => {
    const provider = new ClerkIdentityProvider(stubClerkClient(SIGNED_IN_STATE));
    const decision = await provider.authorize({ principal, role: 'org:admin' } as AccessRequest);
    expect(decision.allowed).toBe(true);
  });

  it('denies when the role is missing', async () => {
    const provider = new ClerkIdentityProvider(stubClerkClient(SIGNED_IN_STATE));
    const decision = await provider.authorize({ principal, role: 'org:owner' });
    expect(decision.allowed).toBe(false);
  });
});

describe('createClerkIdentityProvider', () => {
  it('constructs a ClerkIdentityProvider by building a real clerkClient (factory shape)', () => {
    // We exercise the factory wiring without making a network call. A real
    // clerkClient built here would still need a valid token to authenticate; we
    // only assert the factory returns the right class and forwards options.
    const provider = createClerkIdentityProvider({
      secretKey: 'sk_test_dummy',
      publishableKey: 'pk_test_dummy',
      jwtKey: '-----BEGIN PUBLIC KEY-----\nMIIBIjAN\n-----END PUBLIC KEY-----',
      authorizedParties: ['https://app.example.com'],
    });
    expect(provider).toBeInstanceOf(ClerkIdentityProvider);
  });
});
