import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { Unauthenticated } from './unauthenticated.js';
import type { AccessDecision } from './access.js';
import type { Principal } from './principal.js';
import type { IIdentityProvider } from './identity-provider.js';

const moduleDir = dirname(fileURLToPath(import.meta.url));

describe('core identity types', () => {
  it('Principal carries the normalized fields a provider adapter fills', () => {
    const principal: Principal = {
      id: 'user_123',
      orgId: 'org_abc',
      roles: ['org:admin'],
      permissions: ['org:classes:manage'],
      claims: { sub: 'user_123', org_id: 'org_abc' },
    };
    expect(principal.id).toBe('user_123');
    expect(principal.claims).toEqual({ sub: 'user_123', org_id: 'org_abc' });
  });

  it('AccessDecision carries allowed and an optional reason', () => {
    const allow: AccessDecision = { allowed: true };
    const deny: AccessDecision = { allowed: false, reason: 'missing permission' };
    expect(allow.allowed).toBe(true);
    expect(deny.reason).toBe('missing permission');
  });

  it('IIdentityProvider is a framework-free contract (type only)', () => {
    const fake: IIdentityProvider = {
      async authenticate(): Promise<Principal> {
        return { id: 'x', roles: [], permissions: [], claims: {} };
      },
      async authorize({ permission }): Promise<AccessDecision> {
        return { allowed: permission === undefined, reason: 'denied' };
      },
    };
    expect(typeof fake.authenticate).toBe('function');
  });
});

describe('Unauthenticated outcome', () => {
  it('is a plain Error subclass carrying no wire shape', () => {
    const err = new Unauthenticated('missing token');
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('Unauthenticated');
    expect(err.message).toBe('Unauthenticated: missing token');
  });

  it('defaults its message when no reason is supplied', () => {
    expect(new Unauthenticated().message).toBe('Unauthenticated');
  });

  it('is caught by `instanceof` at a framework binding (the 401 mapping contract)', () => {
    function map(err: unknown): number {
      return err instanceof Unauthenticated ? 401 : 500;
    }
    expect(map(new Unauthenticated('expired'))).toBe(401);
    expect(map(new Error('boom'))).toBe(500);
  });
});

describe('core source has zero provider/framework imports (boundary rule)', () => {
  it('src/core contains no import of @clerk/backend, firebase-admin, hono, or next', () => {
    const entries = readFileSync(resolve(moduleDir, 'index.ts'), 'utf8');
    const neighbors = [
      'access.ts',
      'identity-provider.ts',
      'principal.ts',
      'unauthenticated.ts',
    ];
    const coreSources = [
      entries,
      ...neighbors.map((name) => readFileSync(resolve(moduleDir, name), 'utf8')),
    ].join('\n');

    const forbidden = /from\s+['"](@clerk\/backend|firebase-admin(\/auth)?|hono(\/factory)?|next)(\/[^'"]*)?['"]/g;
    expect(forbidden.test(coreSources)).toBe(false);
  });
});
