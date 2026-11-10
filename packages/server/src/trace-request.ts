import type { MiddlewareHandler } from 'hono';
import { createMiddleware } from 'hono/factory';
import { matchedRoutes } from 'hono/route';

/** The part of a runtime's span {@link traceRequest} writes; Workers' span satisfies it. */
export interface RequestSpan {
  updateName(name: string): unknown;
  setAttribute(key: string, value: string): unknown;
  setStatus(status: { code: 'error' }): unknown;
}

/** What {@link traceRequest} is told about the runtime it traces for. */
export interface TraceRequestOptions {
  /** The request's server span, read after the answer; `undefined` or `null` where the runtime has none. */
  readonly activeSpan: () => RequestSpan | undefined | null;
}

/**
 * Middleware that names the request's span `<METHOD> <route template>` once the answer exists, sets
 * `http.route` to the template, and marks a 5xx answer as an error with its status as `error.type`. A 4xx
 * answer leaves the span's status unset. The name is the method alone, and
 * `http.route` is not set, only where no route matched. It does nothing where `activeSpan` returns no span.
 *
 * Mount it before the routes, with `app.use('*', ...)`, so a refusal rendered by `onError` is the answer it reads.
 * The template is the path in full, mount prefix included, of the route that answered, or of the route that
 * would have answered after the middleware that refused or threw. A middleware (method `ALL`) is never the
 * template, so a route registered with `app.all` is read as one and its span gets the method alone. Needs hono 4.8.0 or later for `hono/route`.
 */
export function traceRequest(options: TraceRequestOptions): MiddlewareHandler {
  return createMiddleware(async (c, next) => {
    await next();
    const span = options.activeSpan();
    if (!span) return;
    const route = matchedRoutes(c)
      .slice(c.req.routeIndex)
      .find((matched) => matched.method !== 'ALL')?.path;
    span.updateName(route ? `${c.req.method} ${route}` : c.req.method);
    if (route) span.setAttribute('http.route', route);
    if (c.res.status >= 500) {
      span.setAttribute('error.type', String(c.res.status));
      span.setStatus({ code: 'error' });
    }
  });
}
