import { RequestForbidden } from '@zeroxsolutions/response';
import type { NotFoundHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { METHOD_NAME_ALL } from 'hono/router';
import { TrieRouter } from 'hono/router/trie-router';
import type { SurfaceVocabulary } from './surface-vocabulary.js';

/** What {@link jsonApiNotFound} is told about the surface it answers for. */
export interface NotFoundOptions extends SurfaceVocabulary {
  /** The routes the app serves, as `app.routes` lists them; a PATCH to a path one serves for another method answers 403. */
  readonly routes?: readonly { readonly method: string; readonly path: string }[];
}

/**
 * The `notFound` handler a JSON:API surface installs; it throws, so the surface's `onError` renders and logs the
 * answer. A surface installing it installs {@link createErrorHandler} as its `onError`, or hono answers the throw
 * with its own text 500.
 *
 * A PATCH to a path some route in {@link NotFoundOptions.routes} serves for another method throws
 * `RequestForbidden` at `/data`, which JSON:API 1.1 answers 403; anything else throws a 404 `HTTPException`,
 * answered `<namespace>.not_found`. Without `routes`, every request is the 404.
 */
export function jsonApiNotFound(options: NotFoundOptions): NotFoundHandler {
  // Built on the first unmatched request, because `routes` is the app's own array and fills as routes mount.
  // TrieRouter matches strictly, as the app's default router does; PatternRouter and LinearRouter also match
  // `/things/1/` against `/things/:id`, which the app answers 404.
  let served: TrieRouter<true> | undefined;
  return (c) => {
    if (c.req.method === 'PATCH' && options.routes !== undefined) {
      served ??= routerServing(options.routes);
      if (served.match(c.req.method, c.req.path)[0].length > 0) {
        throw new RequestForbidden('/data', 'This resource does not support an update.');
      }
    }
    throw new HTTPException(404);
  };
}

// Middleware mounts with method `ALL`, so leaving those out keeps a path only middleware covers a 404.
function routerServing(routes: NonNullable<NotFoundOptions['routes']>): TrieRouter<true> {
  const router = new TrieRouter<true>();
  for (const route of routes) {
    if (route.method !== METHOD_NAME_ALL) router.add(METHOD_NAME_ALL, route.path, true);
  }
  return router;
}
