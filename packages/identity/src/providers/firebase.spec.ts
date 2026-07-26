import { FirebaseIdentityProvider } from './firebase.js';
import { Unauthenticated } from '../core/index.js';
import type { Principal } from '../core/index.js';
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';

/** Build a stub `Auth` whose `verifyIdToken` returns a controlled DecodedIdToken. */
function stubAuth(
  behavior: ((token: string) => DecodedIdToken) | { rejectWith: unknown },
): Auth {
  const verifyIdToken = (token: string): Promise<DecodedIdToken> => {
    if ('rejectWith' in behavior) return Promise.reject(behavior.rejectWith);
    return Promise.resolve(behavior(token));
  };
  return { verifyIdToken } as unknown as Auth;
}

const BASE_DECODED: DecodedIdToken = {
  aud: 'proj',
  auth_time: 1,
  exp: 9999,
  iat: 1,
  iss: 'https://securetoken.google.com/proj',
  sub: 'uid_42',
  uid: 'uid_42',
  firebase: { identities: {}, sign_in_provider: 'password' },
};

const VALID_TOKEN = 'header.payload.signature';

function requestWithBearer(token: string): Request {
  return new Request('https://app.example.com/', {
    headers: { authorization: `Bearer ${token}` },
  });
}

describe('FirebaseIdentityProvider.authenticate', () => {
  it('maps a verified token with custom claims to a Principal', async () => {
    const provider = new FirebaseIdentityProvider(
      stubAuth((token) => ({
        ...BASE_DECODED,
        uid: token === VALID_TOKEN ? 'uid_42' : 'wrong',
        email: 'member@example.com',
        roles: ['admin'],
        permissions: ['classes:manage'],
        orgId: 'org_7',
      })),
    );

    const principal = await provider.authenticate(requestWithBearer(VALID_TOKEN));
    expect(principal).toEqual<Principal>({
      id: 'uid_42',
      email: 'member@example.com',
      orgId: 'org_7',
      roles: ['admin'],
      permissions: ['classes:manage'],
      claims: expect.objectContaining({ uid: 'uid_42', orgId: 'org_7' }),
    });
  });

  it('treats a verified token WITHOUT custom claims as a valid Principal with empty roles', async () => {
    const provider = new FirebaseIdentityProvider(
      stubAuth(() => ({ ...BASE_DECODED, uid: 'uid_42' })),
    );
    const principal = await provider.authenticate(requestWithBearer(VALID_TOKEN));
    expect(principal.roles).toEqual([]);
    expect(principal.permissions).toEqual([]);
    expect(principal.orgId).toBeUndefined();
    expect(principal.id).toBe('uid_42');
  });

  it('raises Unauthenticated when the bearer token is missing', async () => {
    const provider = new FirebaseIdentityProvider(stubAuth(() => BASE_DECODED));
    await expect(provider.authenticate(new Request('https://app.example.com/'))).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });

  it('raises Unauthenticated when verifyIdToken rejects (invalid/expired token)', async () => {
    const provider = new FirebaseIdentityProvider(
      stubAuth({ rejectWith: new Error('invalid token') }),
    );
    await expect(provider.authenticate(requestWithBearer('not-a-real-id-token'))).rejects.toBeInstanceOf(
      Unauthenticated,
    );
  });
});

describe('FirebaseIdentityProvider.authorize', () => {
  const principal: Principal = {
    id: 'uid_42',
    roles: ['admin'],
    permissions: ['classes:manage', 'students:read'],
    claims: {},
  };
  const provider = new FirebaseIdentityProvider(stubAuth(() => BASE_DECODED));

  it('allows when the principal carries the required permission', async () => {
    const decision = await provider.authorize({ principal, permission: 'classes:manage' });
    expect(decision.allowed).toBe(true);
  });

  it('denies when the permission is missing', async () => {
    const decision = await provider.authorize({ principal, permission: 'billing:manage' });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain('billing:manage');
  });
});

describe('FirebaseIdentityProvider custom claim keys', () => {
  it('honors a non-default claim key contract', async () => {
    const provider = new FirebaseIdentityProvider(
      stubAuth(() => ({ ...BASE_DECODED, tenant_roles: ['editor'], tenant_perms: ['read'] })),
      { rolesClaimKey: 'tenant_roles', permissionsClaimKey: 'tenant_perms', orgIdClaimKey: 'tenant_id' },
    );
    const principal = await provider.authenticate(requestWithBearer(VALID_TOKEN));
    expect(principal.roles).toEqual(['editor']);
    expect(principal.permissions).toEqual(['read']);
  });
});
