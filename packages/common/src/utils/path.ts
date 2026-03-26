import { match, MatchFunction } from 'path-to-regexp';

export interface StaticRoute {
  pathname: string;
  build: () => string;
  matcher: MatchFunction<object>;
}

export interface DynamicRoute<P extends Record<string, string>> {
  pathname: string;
  build: (params: P) => string;
  matcher: MatchFunction<P>;
}

export function createStaticRoute(path: string, buildFn: () => string): StaticRoute {
  return {
    pathname: path,
    build: buildFn,
    matcher: match(path, { decode: decodeURIComponent, end: true }),
  };
}

export function createDynamicRoute<P extends Record<string, string>>(
  path: string,
  buildFn: (params: P) => string,
): DynamicRoute<P> {
  return {
    pathname: path,
    build: buildFn,
    matcher: match<P>(path, { decode: decodeURIComponent, end: true }),
  };
}
