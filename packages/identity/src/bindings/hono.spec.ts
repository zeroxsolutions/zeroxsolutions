import { Hono } from 'hono';
import type { AccessDecision, IIdentityProvider, Principal } from '../core/index.js';
import { Unauthenticated } from '../core/index.js';
import { identityMiddleware, requirePermission, requireRole } from './hono.js';

/** Build a fake IIdentityProvider with controlled authenticate + authorize behavior. */
function fakeProvider(opts: {
  authenticate: (req: Request) => Principal | Unauthenticated;
  authorize?: (req: { principal: Principal; permission?: string; role?: string }) => AccessDecision;
}): IIdentityProvider {
  return {
    async authenticate(request: Request): Promise<Principal> {
      const result = opts.authenticate(request);
      if (result instanceof Unauthenticated) throw result;
      return result;
    },
    async authorize(req): Promise<AccessDecision> {
      return (
        opts.authorize?.(req) ?? { allowed: true }
      );
    },
  };
}

const PRINCIPAL: Principal = {
  id: 'uid_42',
  orgId: 'org_7',
  roles: ['admin'],
  permissions: ['classes:manage'],
  claims: {},
};

function buildApp(provider: IIdentityProvider): Hono {
  const app = new Hono();
  app.use('/protected/*', identityMiddleware(provider));
  app.get('/protected/me', (c) => c.json({ id: c.get('principal').id }));
  app.get(
    '/protected/classes',
    requirePermission(provider, 'classes:manage'),
    (c) => c.json({ ok: true }),
  );
  app.get(
    '/protected/admin',
    requireRole(provider, 'admin'),
    (c) => c.json({ ok: true }),
  );
  return app;
}

describe('identityMiddleware', () => {
  it('places the resolved Principal on context (downstream handlers can read it)', async () => {
    const provider = fakeProvider({ authenticate: () => PRINCIPAL });
    const res = await buildApp(provider).request('/protected/me');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'uid_42' });
  });

  it('returns 401 when the provider raises Unauthenticated (invalid token)', async () => {
    const provider = fakeProvider({ authenticate: () => new Unauthenticated('expired') });
    const res = await buildApp(provider).request('/protected/me');
    expect(res.status).toBe(401);
    const body = (await res.json()) as { errors: { status: string }[] };
    expect(body.errors[0].status).toBe('401');
  });
});

describe('requirePermission', () => {
  it('returns 403 when the principal lacks the required permission', async () => {
    const provider = fakeProvider({
      authenticate: () => PRINCIPAL,
      authorize: ({ permission }) => ({
        allowed: permission !== 'classes:manage',
        reason: 'denied',
      }),
    });
    const res = await buildApp(provider).request('/protected/classes');
    expect(res.status).toBe(403);
  });

  it('continues to the handler when the principal has the required permission', async () => {
    const provider = fakeProvider({
      authenticate: () => PRINCIPAL,
      authorize: ({ permission }) => ({ allowed: permission === 'classes:manage' }),
    });
    const res = await buildApp(provider).request('/protected/classes');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe('requireRole', () => {
  it('returns 403 when the principal lacks the required role', async () => {
    const provider = fakeProvider({
      authenticate: () => PRINCIPAL,
      authorize: ({ role }) => ({ allowed: role !== 'admin', reason: 'denied' }),
    });
    const res = await buildApp(provider).request('/protected/admin');
    expect(res.status).toBe(403);
  });

  it('continues to the handler when the principal has the required role', async () => {
    const provider = fakeProvider({
      authenticate: () => PRINCIPAL,
      authorize: ({ role }) => ({ allowed: role === 'admin' }),
    });
    const res = await buildApp(provider).request('/protected/admin');
    expect(res.status).toBe(200);
  });
});
