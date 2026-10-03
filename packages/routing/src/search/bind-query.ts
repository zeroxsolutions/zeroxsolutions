import type {
  ClientCollectionQuery,
  ClientFieldsets,
  ClientFilterCondition,
  ClientInclude,
  DEFAULT_MAX_LIMIT,
  SortableOf,
} from '@zeroxsolutions/query';
import type { StateOf } from './define-search.js';
import type { SearchKey, SearchKeys, SearchRole } from './keys.js';

type ValueOf<Key> = Key extends SearchKey<infer Value, SearchRole> ? Value : never;

/** What a key holds when it says something: `null` and a switched-off flag never reach the query. */
type Present<Key> = Exclude<ValueOf<Key>, null | false>;

/** The keys a filter may map: not a record, not the page or its size, not the sort. */
type FilterNameOf<Keys extends SearchKeys> = {
  [Name in keyof Keys]: Keys[Name] extends
    | { readonly role: 'record' }
    | { readonly paging: object }
    | { readonly sorting: true }
    ? never
    : Name;
}[keyof Keys] &
  string;

/** Every field and operator of `P` whose condition takes what the key holds as its value. */
type PairFor<P, Value> =
  ClientFilterCondition<P> extends infer Condition
    ? Condition extends { readonly field: infer Field; readonly operator: infer Operator; readonly value?: infer Takes }
      ? [Value] extends [Exclude<Takes, undefined>]
        ? readonly [Field, Operator]
        : never
      : never
    : never;

type SortNameOf<Keys extends SearchKeys> = {
  [Name in keyof Keys]: Keys[Name] extends { readonly sorting: true } ? Name : never;
}[keyof Keys];

type ColumnOf<Sort> = Sort extends readonly (infer One)[]
  ? ColumnOf<One>
  : Sort extends `-${infer Column}`
    ? Column
    : Sort;

type SortColumnsOf<Keys extends SearchKeys> = [SortNameOf<Keys>] extends [never]
  ? never
  : ColumnOf<Exclude<ValueOf<Keys[SortNameOf<Keys>]>, null>> & string;

/** How a route's state maps onto the collection read whose permit list is `P`. */
export interface QueryMapOf<Keys extends SearchKeys, P> {
  readonly filter?: [FilterNameOf<Keys>] extends [never]
    ? never
    : { readonly [Name in FilterNameOf<Keys>]?: PairFor<P, Present<Keys[Name]>> };
  /** Conditions no single key holds, appended after `filter`'s. */
  readonly where?: (state: StateOf<Keys>) => readonly ClientFilterCondition<P>[];
  readonly sort?: [SortColumnsOf<Keys>] extends [never]
    ? never
    : { readonly [Column in SortColumnsOf<Keys>]: SortableOf<P> };
  readonly fields?: ClientFieldsets<P>;
  readonly include?: readonly ClientInclude<P>[];
  /**
   * The permit list's `maxLimit`, where its type is a wide `number` the type cannot compare. A fixed `paging({ size })`
   * is compared only here, at runtime, since a literal `maxLimit` lives only in the type and the fixed size only at
   * runtime.
   */
  readonly maxLimit?: number;
}

/** A route bound to the collection read whose permit list is `P`. */
export interface SearchQuery<Keys extends SearchKeys, P> {
  /** The read `state` asks for, as the input of the query package's `collectionQuery<P>`. */
  toQuery(state: StateOf<Keys>): ClientCollectionQuery<P>;
}

/**
 * Orders two non-negative integers by their decimal digits, so no tuple as long as the number is built: a longer
 * string is the larger number, and at one length the first digit that differs decides.
 */
type Compare<
  A extends string,
  B extends string,
  Decided extends 'lt' | 'eq' | 'gt' = 'eq',
> = A extends `${infer AHead}${infer ATail}`
  ? B extends `${infer BHead}${infer BTail}`
    ? Compare<
        ATail,
        BTail,
        Decided extends 'eq'
          ? AHead extends BHead
            ? 'eq'
            : '0123456789' extends `${string}${AHead}${string}${BHead}${string}`
              ? 'lt'
              : 'gt'
          : Decided
      >
    : 'gt'
  : B extends ''
    ? Decided
    : 'lt';
type AtMost<A extends number, B extends number> = Compare<`${A}`, `${B}`> extends 'gt' ? false : true;

type SizeOf<Keys extends SearchKeys> = {
  [Name in keyof Keys]: Keys[Name] extends { readonly paging: { readonly part: 'size' } } ? ValueOf<Keys[Name]> : never;
}[keyof Keys];

/** `false` where any of `Sizes` exceeds `Max`, each size compared on its own. */
type EachAtMost<Sizes extends number, Max extends number> = Sizes extends number ? AtMost<Sizes, Max> : never;

/** The cap a size is held to: `P`'s own `maxLimit`, or the parser's default where `P` names none. */
type LimitOf<P> = 'maxLimit' extends keyof P
  ? Exclude<P['maxLimit' & keyof P], undefined>
  : typeof DEFAULT_MAX_LIMIT;

/**
 * `unknown` where every offered size fits the literal cap `LimitOf<P>` names, and a named error where one does not. A
 * route offering no choice of sizes has none to compare, and a wide `maxLimit` cannot be compared; both pass.
 */
type SizesWithin<Keys extends SearchKeys, P> = [LimitOf<P>] extends [infer Max extends number]
  ? number extends Max
    ? unknown
    : [SizeOf<Keys>] extends [never]
      ? unknown
      : false extends EachAtMost<SizeOf<Keys> & number, Max>
        ? { readonly 'a size the route offers exceeds the permit list maxLimit': Max }
        : unknown
  : unknown;

type KeysOfRoute<Route> = Route extends { readonly keys: infer Keys extends SearchKeys } ? Keys : never;

/** What `bindQuery<P>()` answers: the function that takes the route and its map. */
export type QueryBinder<P> = <Route extends { readonly keys: SearchKeys }>(
  route: Route & SizesWithin<KeysOfRoute<Route>, P>,
  map: QueryMapOf<KeysOfRoute<Route>, P>,
) => SearchQuery<KeysOfRoute<Route>, P>;

type Values = Record<string, unknown>;
type Pair = readonly [field: string, operator: string];

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    value === false ||
    (Array.isArray(value) && value.length === 0)
  );
}

function sizesOf(key: SearchKey<unknown> | undefined): readonly number[] {
  return key?.paging?.part === 'size' ? key.paging.sizes : [];
}

/**
 * Binds a route declared with `defineSearch` to the collection read whose permit list is `P`, imported as a type.
 * Called twice so that `P` is the one type argument written and the route and its map are inferred.
 *
 * @example
 * ```ts
 * const placeListQuery = bindQuery<typeof placeQueryPermits>()(places, {
 *   filter: { q: ['name', 'contains'], status: ['status', 'equals'] },
 *   sort: { place: 'name', updated: 'updatedAt' },
 * });
 * collectionQuery<typeof placeQueryPermits>(placeListQuery.toQuery(places.read(searchParams).state));
 * ```
 */
export function bindQuery<P>(): QueryBinder<P> {
  return (route, map) => {
    const keys: SearchKeys = route.keys;
    const names = Object.keys(keys);
    const sortName = names.find((name) => keys[name]?.sorting === true);
    const pageName = names.find((name) => keys[name]?.paging?.part === 'page');
    const sizeName = names.find((name) => keys[name]?.paging?.part === 'size');
    const page = pageName === undefined ? undefined : keys[pageName]?.paging;
    const fixedSize = page?.part === 'page' ? page.fixedSize : null;
    const filterMap = (map.filter ?? {}) as Readonly<Record<string, Pair | undefined>>;
    const sortMap = map.sort as Readonly<Record<string, string>> | undefined;

    if (map.maxLimit !== undefined) {
      const maxLimit = map.maxLimit;
      const sizes = sizeName === undefined ? (fixedSize === null ? [] : [fixedSize]) : sizesOf(keys[sizeName]);
      const over = sizes.filter((size) => size > maxLimit);
      // Thrown where the binding is declared, so a module that loads it fails in its first test rather than
      // skipping rows in production: the gateway clamps the page while its links step by the size asked for.
      if (over.length > 0) throw new RangeError(`sizes ${over.join(', ')} exceed maxLimit ${maxLimit}`);
    }

    return {
      toQuery: (state): ClientCollectionQuery<P> => {
        const values = state as Values;
        const filter: unknown[] = [];
        for (const [name, pair] of Object.entries(filterMap)) {
          if (pair === undefined || isEmpty(values[name])) continue;
          filter.push({ field: pair[0], operator: pair[1], value: values[name] });
        }
        filter.push(...(map.where?.(state) ?? []));

        const query: Values = {};
        if (filter.length > 0) query['filter'] = filter;

        const sort = sortName === undefined || sortMap === undefined ? null : values[sortName];
        if (sort !== null && sort !== undefined && !(Array.isArray(sort) && sort.length === 0)) {
          query['sort'] = (Array.isArray(sort) ? sort : [sort]).map((word: string) => {
            const descending = word.startsWith('-');
            return { field: sortMap?.[descending ? word.slice(1) : word], direction: descending ? 'desc' : 'asc' };
          });
        }

        if (pageName !== undefined) {
          const size = sizeName === undefined ? (fixedSize ?? 1) : (values[sizeName] as number);
          // Both halves always: the gateway renders its links over the limit it was sent.
          query['offset'] = ((values[pageName] as number) - 1) * size;
          query['limit'] = size;
        }
        if (map.fields !== undefined) query['fields'] = map.fields;
        if (map.include !== undefined) query['include'] = map.include;
        return query as ClientCollectionQuery<P>;
      },
    };
  };
}
