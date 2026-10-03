import type { StaticRoute } from '../lib/create-route.js';
import { buildSearch } from './build.js';
import { createCodec, type SearchInput, type Values } from './codec.js';
import { carried, fromForm } from './form.js';
import type { SearchKey, SearchKeys, SearchRole } from './keys.js';
import { lastPage } from './paging.js';
import { readSearch } from './read.js';
import { isFiltered, resetSearch } from './reset.js';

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

/** A partial state for `build`, in which `null` puts a key back to its default and closes a record. */
export type ChangesOf<Keys extends SearchKeys> = { readonly [Name in keyof Keys]?: ValueOf<Keys[Name]> | null };

/** What `read` answers. */
export interface ReadOf<Keys extends SearchKeys> {
  readonly state: StateOf<Keys>;
  /** The href of `state`, with the params the route does not declare kept after it, in arrival order. */
  readonly canonicalHref: string;
  /** Whether a declared key arrived more than once, the one case a page redirects on. */
  readonly repeated: boolean;
}

type HasPaging<Keys extends SearchKeys> = {
  [Name in keyof Keys]: Keys[Name] extends { readonly paging: { readonly part: 'page' } } ? true : never;
}[keyof Keys] extends never
  ? false
  : true;

type Members<Keys extends SearchKeys, Params extends unknown[]> = {
  /** The declarations the route was defined with. */
  readonly keys: Keys;
  build(...args: [...Params, state: StateOf<Keys>, changes?: ChangesOf<Keys>]): string;
  read(...args: [...Params, searchParams: SearchInput]): ReadOf<Keys>;
  reset(...args: [...Params, state: StateOf<Keys>]): string;
  fromForm(...args: [...Params, formData: FormData]): string;
  isFiltered(state: StateOf<Keys>): boolean;
  carried(
    state: StateOf<Keys>,
    options?: { readonly except?: readonly (keyof Keys & string)[] },
  ): Array<[name: string, value: string]>;
} & (HasPaging<Keys> extends true ? { lastPage(state: StateOf<Keys>, total: number): number } : unknown);

/** A route the root entry builds, static or dynamic. */
export type AnyRoute = Pick<StaticRoute, 'pathname'> & { readonly build: (...params: never[]) => string };

/** What `defineSearch` answers: the route it was given, with its search functions added. */
export type SearchRoute<Route extends AnyRoute, Keys extends SearchKeys> =
  Parameters<Route['build']> extends [params: infer Params]
    ? Omit<Route, 'build'> & { build(params: Params): string } & Members<Keys, [params: Params]>
    : Omit<Route, 'build'> & { build(): string } & Members<Keys, []>;

type KeysOf<Route> = Route extends { read(...args: never[]): ReadOf<infer Keys> } ? Keys : never;

/** The state a route declared with `defineSearch` reads to and builds from. */
export type SearchState<Route> = StateOf<KeysOf<Route>>;

/** The partial state a route's `build` takes as its changes. */
export type SearchChanges<Route> = ChangesOf<KeysOf<Route>>;

/** What a route's `read` answers. */
export type SearchRead<Route> = ReadOf<KeysOf<Route>>;

/**
 * Adds a route's search params to the route: what each key reads as, what Reset does to it, and the
 * functions that read the URL into a state and build an href back out of one.
 *
 * A route takes path params where its `build` declares a parameter. A `build` that takes them through a rest
 * parameter (`(...args) => ...`) declares none at runtime, so such a wrapper is not a route this takes.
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
  // A dynamic route's functions take its path params first. It has them where its `build` declares a parameter,
  // the question `SearchRoute` asks of the type; the pattern can say otherwise.
  const dynamic = route.build.length > 0;
  const split = (args: unknown[]): [path: string, rest: unknown[]] =>
    dynamic ? [build(args[0]), args.slice(1)] : [build(), args];

  return {
    ...route,
    keys,
    build: (...args: unknown[]): string => {
      const [path, [state, changes]] = split(args);
      if (state === undefined) return path;
      return buildSearch(codec, path, state as Values, changes as Values | undefined);
    },
    read: (...args: unknown[]): unknown => {
      const [path, [input]] = split(args);
      return readSearch(codec, path, input as SearchInput);
    },
    reset: (...args: unknown[]): string => {
      const [path, [state]] = split(args);
      return resetSearch(codec, path, state as Values);
    },
    fromForm: (...args: unknown[]): string => {
      const [path, [formData]] = split(args);
      return fromForm(codec, path, formData as FormData);
    },
    isFiltered: (state: Values): boolean => isFiltered(codec, state),
    carried: (state: Values, options: { readonly except?: readonly string[] } = {}): Array<[string, string]> =>
      carried(codec, state, options.except),
    lastPage: (state: Values, total: number): number => lastPage(codec, state, total),
  };
}
