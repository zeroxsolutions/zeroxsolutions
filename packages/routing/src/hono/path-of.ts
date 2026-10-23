import { pathSegment } from '../lib/path-segment.js';

/**
 * An endpoint of hono's typed client, which spells its own URL from `A`: the route's params, and its query
 * where it declares one.
 */
interface UrlSpelling<A> {
  $url(arg?: A): URL;
}

/**
 * The path and query `endpoint` answers at, with each path param escaped as one segment, for an `<img src>`
 * or a link the browser resolves against the app's own origin.
 *
 * hono's `$url` builds an absolute `URL`, so `endpoint` comes from a client made over any absolute base
 * (`hc<App>('http://gateway.invalid')`), and only its path and query are answered. It puts a param into the
 * path as given, which is why each one goes through `pathSegment` first.
 *
 * @example
 * ```ts
 * pathOf(paths.api.v1.posts[':postId'].photos[':photoId'], { param: { postId, photoId } });
 * // '/api/v1/posts/post_01.../photos/photo_01...'
 * ```
 */
export function pathOf<A>(endpoint: UrlSpelling<A>, arg: A): string {
  const { param, ...rest } = arg as { param?: Record<string, string> };
  const escaped =
    param === undefined
      ? undefined
      : Object.fromEntries(Object.entries(param).map(([name, value]) => [name, pathSegment(value)]));
  const url = endpoint.$url({ ...rest, ...(escaped === undefined ? {} : { param: escaped }) } as A);

  return url.pathname + url.search;
}
