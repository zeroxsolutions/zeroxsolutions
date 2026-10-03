import { match, type MatchFunction } from 'path-to-regexp';

/** A route with no path parameters: a fixed pathname, a URL builder, and a matcher. */
export interface StaticRoute {
  pathname: string;
  /** Returns the concrete URL for this route. */
  build: () => string;
  /** Tests a path against this route, decoding path segments. */
  matcher: MatchFunction<object>;
}

/** A route parameterized by `P`: its builder takes the params and its matcher extracts them. */
export interface DynamicRoute<P extends Record<string, string>> {
  pathname: string;
  /** Returns the concrete URL for the given params. */
  build: (params: P) => string;
  /** Tests a path against this route, returning the extracted params or `false`. */
  matcher: MatchFunction<P>;
}

/**
 * Builds a parameter-free route from a pattern and a URL builder.
 *
 * @param path - route pattern in path-to-regexp syntax
 *
 * @example
 * ```ts
 * const home = createStaticRoute('/home', () => '/home');
 * home.build();          // '/home'
 * home.matcher('/home'); // truthy
 * ```
 */
export function createStaticRoute(path: string, buildFn: () => string): StaticRoute {
  return {
    pathname: path,
    // Wrapped so `build.length` is the 0 the type declares, whatever `buildFn` lists; `defineSearch` reads it.
    build: () => buildFn(),
    matcher: match(path, { decode: decodeURIComponent, end: true }),
  };
}

/**
 * Builds a parameterized route whose builder takes `P` and whose matcher extracts `P`.
 *
 * @param path - route pattern with named params, in path-to-regexp syntax
 *
 * @example
 * ```ts
 * const student = createDynamicRoute<{ id: string }>('/students/:id', ({ id }) => `/students/${id}`);
 * student.build({ id: 'abc' });        // '/students/abc'
 * student.matcher('/students/abc');    // { params: { id: 'abc' }, ... }
 * ```
 */
export function createDynamicRoute<P extends Record<string, string>>(
  path: string,
  buildFn: (params: P) => string,
): DynamicRoute<P> {
  return {
    pathname: path,
    // Wrapped so `build.length` is the 1 the type declares, even for a default parameter; `defineSearch` reads it.
    build: (params: P) => buildFn(params),
    matcher: match<P>(path, { decode: decodeURIComponent, end: true }),
  };
}
