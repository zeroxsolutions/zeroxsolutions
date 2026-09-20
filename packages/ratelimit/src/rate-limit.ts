import { BASE_ERROR_CODES, JsonApiError } from '@zeroxsolutions/response';
import type { Env, MiddlewareHandler } from 'hono';
import type { GetConnInfo } from 'hono/conninfo';
import { createMiddleware } from 'hono/factory';
import { routePath } from 'hono/route';
import { METHOD_NAME_ALL } from 'hono/router';
import { TrieRouter } from 'hono/router/trie-router';

/**
 * The counter a ceiling is spent against, as a platform binding already offers it.
 *
 * Declared by its shape rather than imported from a runtime's own types, so this package names no
 * platform: a Cloudflare Workers `ratelimits` binding satisfies it unchanged, and so does a fake a
 * spec hands the app in its place.
 *
 * `success` is the whole answer. There is no remaining count and no window, so nothing built on this
 * can tell a caller how much is left or when to come back.
 */
export interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/**
 * The bindings of `E` that hold a counter, so a ceiling naming any other binding is a compile error.
 *
 * @typeParam E - the Hono environment of the app this is mounted on, whose `Bindings` are what the
 *   worker's own generated environment type declares
 */
export type LimiterBinding<E extends Env> = {
  [Name in keyof NonNullable<E['Bindings']>]: NonNullable<E['Bindings']>[Name] extends Limiter ? Name : never;
}[keyof NonNullable<E['Bindings']>] &
  string;

/** One ceiling a caller is counted against. */
export interface Ceiling<E extends Env> {
  /** The binding holding the count, which is also the prefix every key written to it carries. */
  readonly binding: LimiterBinding<E>;
}

/**
 * A ceiling, and the calls under this mount that spend it.
 *
 * Each call is a path RELATIVE to the mount, carrying no leading slash - `sign-in`,
 * `email-otp/send-verification-otp` - and each claims that path and everything below it. Relative,
 * because such a list is usually a dependency's own route table and that dependency does not know
 * where it was mounted.
 */
export interface Bucket<E extends Env> extends Ceiling<E> {
  readonly calls: readonly string[];
}

/** What one mount holds its callers to. */
export interface RateLimitOptions<E extends Env> {
  /** The named ceilings, tried in the order given; a call matching none falls to {@link fallback}. */
  readonly buckets: readonly Bucket<E>[];
  /**
   * What every call the buckets do not name is counted against.
   *
   * Required rather than optional, because a mount whose list carries no default exempts each route
   * its upstream goes on to add: the new path arrives, matches no bucket, and passes through counted
   * by nothing until somebody notices.
   */
  readonly fallback: Ceiling<E>;
  /**
   * The transport's own namespace - `api`, `back_office` - which the refusal's code is built from, so
   * a client reads `api.rate_limited` rather than a bare `rate_limited` it cannot attribute.
   */
  readonly namespace: string;
  /**
   * How this runtime reports the caller's address.
   *
   * Pass the adapter Hono ships for the runtime the app deploys on: `getConnInfo` from
   * `hono/cloudflare-workers`, from `hono/bun`, from `hono/deno`. Required rather than defaulted,
   * because a default would pin this package to one runtime.
   */
  readonly connInfo: GetConnInfo;
}

/**
 * Refuses a call from a caller that has spent the ceiling the call's own path is counted against.
 *
 * Mount it on a wildcard, above whatever builds a per-request container, so a refused burst costs
 * nothing behind this line. It throws rather than answering, so the app's one error handler renders
 * the refusal in the surface's own wire spelling.
 *
 * **The key is the caller, never the path.** Keying on the path puts every caller of one route into
 * one bucket, where a single attacker spends the ceiling for everybody; the path decides only WHICH
 * ceiling is spent.
 *
 * A request whose address the runtime cannot report is refused rather than pooled with the others,
 * because a shared bucket for the addressless is one any of them can exhaust for all of them.
 *
 * @param options - the ceilings for the mount this is registered on; `fallback` claims every call
 *   `buckets` does not name
 * @returns the middleware, which calls `next()` only where the ceiling it picked had room
 * @throws {JsonApiError} 429, code `<namespace>.rate_limited`, on a spent ceiling or an
 *   unresolvable address
 *
 * @example
 * ```ts
 * import { getConnInfo } from 'hono/cloudflare-workers';
 *
 * app.use(
 *   '/auth/*',
 *   rateLimit<AppEnvironment>({
 *     namespace: 'api',
 *     connInfo: getConnInfo,
 *     buckets: [{ binding: 'AUTH_CREDENTIAL_RATE_LIMITER', calls: ['sign-in', 'sign-up'] }],
 *     fallback: { binding: 'AUTH_RATE_LIMITER' },
 *   }),
 * );
 * ```
 */
export function rateLimit<E extends Env>(options: RateLimitOptions<E>): MiddlewareHandler<E> {
  const refusal = { ...BASE_ERROR_CODES.TOO_MANY_REQUESTS, code: `${options.namespace}.rate_limited` };

  // A router answers in the order routes were added, so the fallback's `/*` added last is what a call
  // named by no bucket falls to rather than through.
  const ceilings = new TrieRouter<Ceiling<E>>();
  for (const bucket of options.buckets) {
    for (const call of bucket.calls) ceilings.add(METHOD_NAME_ALL, `/${call}/*`, bucket);
  }
  ceilings.add(METHOD_NAME_ALL, '/*', options.fallback);

  return createMiddleware<E>(async (c, next) => {
    const { address } = options.connInfo(c).remote;
    if (!address) {
      throw new JsonApiError(refusal);
    }

    // The registered pattern with the wildcard that made it a prefix taken off it, so what is matched
    // is the path as `calls` spells it and the table stays independent of where it was mounted.
    const mount = routePath(c).replace(/\/?\*$/, '');
    const [matched] = ceilings.match(METHOD_NAME_ALL, c.req.path.slice(mount.length));
    const [ceiling] = matched[0];

    const limiters = c.env as Record<LimiterBinding<E>, Limiter>;
    const { success } = await limiters[ceiling.binding].limit({ key: `${ceiling.binding}:${address}` });
    if (!success) {
      throw new JsonApiError(refusal);
    }

    await next();
  });
}
