import { parse, type Token } from 'path-to-regexp';
import type { StaticRoute } from '../lib/create-route.js';
import { createCodec, type SearchInput } from './codec.js';
import type { SearchKey, SearchKeys, SearchRole } from './keys.js';
import { readSearch } from './read.js';

type ValueOf<Key> = Key extends SearchKey<infer Value, SearchRole> ? Value : never;

type RecordNameOf<Keys extends SearchKeys> = {
  [Name in keyof Keys]: Keys[Name] extends SearchKey<unknown, 'record'> ? Name : never;
}[keyof Keys];

type Flat<Keys extends SearchKeys> = { -readonly [Name in keyof Keys]: ValueOf<Keys[Name]> };

/** At most one record key holds a value: each one set with the others `null`, or all of them `null`. */
type OneOpen<Records> = [keyof Records] extends [never]
  ? unknown
  :
      | {
          [Open in keyof Records]: {
            [Name in keyof Records]: Name extends Open ? NonNullable<Records[Name]> : null;
          };
        }[keyof Records]
      | { [Name in keyof Records]: null };

type Expand<T> = T extends infer O ? { [K in keyof O]: O[K] } : never;

/** What `read` answers for a route declared with `Keys`: every key, with at most one record open. */
export type StateOf<Keys extends SearchKeys> = Expand<
  Omit<Flat<Keys>, RecordNameOf<Keys>> & OneOpen<Pick<Flat<Keys>, RecordNameOf<Keys>>>
>;

/** What `read` answers. */
export interface ReadOf<Keys extends SearchKeys> {
  readonly state: StateOf<Keys>;
  /** The href of `state`, with the params the route does not declare kept after it, in arrival order. */
  readonly canonicalHref: string;
  /** Whether a declared key arrived more than once, the one case a page redirects on. */
  readonly repeated: boolean;
}

type Members<Keys extends SearchKeys, Params extends unknown[]> = {
  read(...args: [...Params, searchParams: SearchInput]): ReadOf<Keys>;
};

/** A route the root entry builds, static or dynamic. */
export type AnyRoute = Pick<StaticRoute, 'pathname'> & { readonly build: (...params: never[]) => string };

/** What `defineSearch` answers: the route it was given, with its search functions added. */
export type SearchRoute<Route extends AnyRoute, Keys extends SearchKeys> =
  Parameters<Route['build']> extends [params: infer Params]
    ? Route & Members<Keys, [params: Params]>
    : Route & Members<Keys, []>;

type KeysOf<Route> = Route extends { read(...args: never[]): ReadOf<infer Keys> } ? Keys : never;

/** The state a route declared with `defineSearch` reads to and builds from. */
export type SearchState<Route> = StateOf<KeysOf<Route>>;

/** What a route's `read` answers. */
export type SearchRead<Route> = ReadOf<KeysOf<Route>>;

function hasParams(tokens: readonly Token[]): boolean {
  return tokens.some(
    (token) =>
      token.type === 'param' || token.type === 'wildcard' || (token.type === 'group' && hasParams(token.tokens)),
  );
}

/**
 * Adds a route's search params to the route: what each key reads as, what Reset does to it, and the
 * functions that read the URL into a state and build an href back out of one.
 *
 * @example
 * ```ts
 * const places = defineSearch(createStaticRoute('/places', () => '/places'), {
 *   q: text({ max: 200 }),
 *   ...paging({ sizes: [10, 20, 50], default: 10 }),
 * });
 * const { state } = places.read('?q=hoi&page=2');
 * places.build(state, { q: 'hue' }); // '/places?q=hue'
 * ```
 */
export function defineSearch<Route extends AnyRoute, const Keys extends SearchKeys>(
  route: Route,
  keys: Keys,
): SearchRoute<Route, Keys>;
export function defineSearch(route: AnyRoute, keys: SearchKeys): unknown {
  const codec = createCodec(keys);
  const build = route.build as (...params: unknown[]) => string;
  // A dynamic route's functions take its path params first; whether it has any is in its pattern.
  const dynamic = hasParams(parse(route.pathname).tokens);
  const split = (args: unknown[]): [path: string, rest: unknown[]] =>
    dynamic ? [build(args[0]), args.slice(1)] : [build(), args];

  return {
    ...route,
    read: (...args: unknown[]): unknown => {
      const [path, [input]] = split(args);
      return readSearch(codec, path, input as SearchInput);
    },
  };
}
