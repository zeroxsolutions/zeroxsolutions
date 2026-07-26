/**
 * Hono framework binding - thin middleware and route guards that delegate
 * every auth decision to an injected {@link IIdentityProvider}. `hono` is an
 * optional peer; install it explicitly:
 *
 * ```sh
 * pnpm add hono
 * ```
 *
 * The binding imports Hono and core types only; it holds no token verification
 * or permission logic of its own (spec: identity-bindings). Mount
 * {@link identityMiddleware} first on the protected surface to resolve and
 * contextualize the `Principal`, then layer {@link requirePermission} /
 * {@link requireRole} per route.
 */
import { createMiddleware } from 'hono/factory';
import type {
  IIdentityProvider,
  Permission,
  Principal,
  Role,
} from '../core/index.js';
import { Unauthenticated } from '../core/index.js';

/**
 * Hono env carrying the resolved {@link Principal}. Apps that already declare
 * an env should intersect this, e.g. `new Hono<{ Variables: IdentityVariables & ... }>()`.
 */
export interface IdentityVariables {
  Variables: {
    /** The caller resolved by {@link identityMiddleware}. */
    principal: Principal;
  };
}

/**
 * Resolve the caller via the injected provider and place the `Principal` on
 * context. `Unauthenticated` is mapped to a 401; any other error is rethrown
 * for the app's `onError` to handle. Mount once on the protected surface,
 * ahead of {@link requirePermission} / {@link requireRole}.
 */
export function identityMiddleware(provider: IIdentityProvider) {
  return createMiddleware<IdentityVariables>(async (c, next) => {
    let principal: Principal;
    try {
      principal = await provider.authenticate(c.req.raw);
    } catch (err) {
      if (err instanceof Unauthenticated) {
        return c.json(unauthenticatedBody(err.message), 401);
      }
      throw err;
    }
    c.set('principal', principal);
    return next();
  });
}

/**
 * Guard a route by required permission: deny -> 403, allow -> continue. Reads
 * the `Principal` that {@link identityMiddleware} set on context and delegates
 * the decision to the provider's `authorize`.
 */
export function requirePermission(provider: IIdentityProvider, permission: Permission) {
  return createMiddleware<IdentityVariables>(async (c, next) => {
    const principal = c.get('principal');
    const decision = await provider.authorize({ principal, permission });
    if (!decision.allowed) {
      return c.json(forbiddenBody(decision.reason), 403);
    }
    return next();
  });
}

/**
 * Guard a route by required role: deny -> 403, allow -> continue. Same shape as
 * {@link requirePermission} for an OR-orthogonal `role` check.
 */
export function requireRole(provider: IIdentityProvider, role: Role) {
  return createMiddleware<IdentityVariables>(async (c, next) => {
    const principal = c.get('principal');
    const decision = await provider.authorize({ principal, role });
    if (!decision.allowed) {
      return c.json(forbiddenBody(decision.reason), 403);
    }
    return next();
  });
}

/** Minimal error body - JSON:API-shaped `errors[]` so a gateway can pass it through. */
function unauthenticatedBody(detail: string): unknown {
  return { errors: [{ status: '401', title: 'Unauthenticated', detail }] };
}

/** Minimal error body - JSON:API-shaped `errors[]`. */
function forbiddenBody(detail: string | undefined): unknown {
  return { errors: [{ status: '403', title: 'Forbidden', detail }] };
}
