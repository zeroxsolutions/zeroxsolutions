import { createMultiParser, createParser, parseAsNumberLiteral, parseAsStringLiteral } from 'nuqs/server';

/**
 * The part of a nuqs parser a declaration holds. Spelled with method syntax, which TypeScript checks
 * bivariantly, so a parser of any value is one: nuqs's own builder types take their value both in and
 * out, and no single instance of them holds a parser of a string beside a parser of a number.
 */
export interface SearchParser {
  readonly type: 'single' | 'multi';
  parse(value: never): unknown;
  serialize(value: never): string | string[];
  eq(a: never, b: never): boolean;
  withDefault(this: never, defaultValue: never): unknown;
}

/** What Reset does to a key, and whether changing it sends the reader back to the first page. */
export type SearchRole = 'filter' | 'view' | 'record';

/** The roles a kind other than `record` may be given in place of its own. */
export type ListRole = 'filter' | 'view';

/**
 * One declared search param: the nuqs parser that reads and writes its value, the value an absent or
 * unreadable param reads as, and its role.
 *
 * `paging` marks the two keys `paging()` declares, which is how `lastPage` and the page reset find them
 * under whatever names they were spread into.
 */
export interface SearchKey<Value, Role extends SearchRole = SearchRole> {
  readonly role: Role;
  readonly parser: SearchParser;
  readonly defaultValue: Value;
  readonly paging?:
    | { readonly part: 'page'; readonly fixedSize: number | null }
    | { readonly part: 'size'; readonly sizes: readonly number[] };
  /** Marks the key `sortOf()` declares, which `bindQuery` maps through its column table. */
  readonly sorting?: true;
}

/** The page key `paging()` declares, which `lastPage` is offered on. */
export type PageKey = SearchKey<number, 'view'> & {
  readonly paging: { readonly part: 'page'; readonly fixedSize: number | null };
};

/** The size key `paging()` declares where it offers a choice of sizes. */
export type SizeKey<Size extends number> = SearchKey<Size, 'view'> & {
  readonly paging: { readonly part: 'size'; readonly sizes: readonly Size[] };
};

/** A route's declarations, keyed by the name each takes in the URL. */
export type SearchKeys = Readonly<Record<string, SearchKey<unknown>>>;

/** A sort on one column: the column's word, with `-` ahead of it for descending. */
export type SortOf<Column extends string> = Column | `-${Column}`;

/**
 * The highest page a screen reads. Past it a page was typed rather than walked to, and `(page - 1) *
 * size` stops being an offset any database reads.
 */
export const MAX_PAGE = 1_000_000;

function sameList<Item>(a: readonly Item[], b: readonly Item[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/**
 * Free text, trimmed and cut at `max`, which every text key declares because the URL is typed by anyone.
 * `is` is the screen's own check of the value's shape, such as an id a filter holds; a value it refuses
 * reads as absent. It answers `boolean` rather than narrowing, since the key's default `''` has no shape.
 */
export function text<Role extends ListRole = 'filter'>(options: {
  readonly max: number;
  readonly role?: Role;
  readonly is?: (value: string) => boolean;
}): SearchKey<string, Role> {
  const is = options.is;

  return {
    role: (options.role ?? 'filter') as Role,
    defaultValue: '',
    parser: createParser<string>({
      parse: (value) => {
        // Trimmed again after the cut, which can leave a space at the new end.
        const read = value.trim().slice(0, options.max).trim();
        if (read === '') return null;
        if (is === undefined) return read;
        // The screen's check, which read promises never throws through.
        try {
          return is(read) ? read : null;
        } catch {
          return null;
        }
      },
      serialize: (value) => value,
    }),
  };
}

/** One of an enumerated set. Without a `default` the key reads as `null` when it is absent. */
export function oneOf<const Value extends string, Role extends ListRole = 'filter'>(
  values: readonly Value[],
  options: { readonly default: Value; readonly role?: Role },
): SearchKey<Value, Role>;
export function oneOf<const Value extends string, Role extends ListRole = 'filter'>(
  values: readonly Value[],
  options?: { readonly role?: Role },
): SearchKey<Value | null, Role>;
export function oneOf<const Value extends string, Role extends ListRole = 'filter'>(
  values: readonly Value[],
  options: { readonly default?: Value; readonly role?: Role } = {},
): SearchKey<Value | null, Role> {
  return {
    role: (options.role ?? 'filter') as Role,
    defaultValue: options.default ?? null,
    parser: parseAsStringLiteral(values),
  };
}

/**
 * Several of an enumerated set, as one key with its values comma-separated.
 *
 * A multi parser rather than nuqs's `parseAsArrayOf`, which reads only the first of a repeated key and
 * neither deduplicates nor orders, and rather than `parseAsNativeArrayOf`, which writes the key once per
 * value: the spelling a link read through `URLSearchParams.get` loses every value but the first of.
 */
export function listOf<const Value extends string, Role extends ListRole = 'filter'>(
  values: readonly Value[],
  options: { readonly role?: Role } = {},
): SearchKey<Value[], Role> {
  return {
    role: (options.role ?? 'filter') as Role,
    defaultValue: [],
    parser: createMultiParser<Value[]>({
      parse: (all) => {
        const named = new Set(all.flatMap((value) => value.split(',')));
        const read = values.filter((value) => named.has(value));
        return read.length === 0 ? null : read;
      },
      serialize: (list) => (list.length === 0 ? [] : [list.join(',')]),
      eq: sameList,
    }),
  };
}

function sortParser<Column extends string>(columns: readonly Column[]) {
  return (value: string): SortOf<Column> | null => {
    const column = value.startsWith('-') ? value.slice(1) : value;
    return (columns as readonly string[]).includes(column) ? (value as SortOf<Column>) : null;
  };
}

/** The order rows arrive in. With `several`, a column named twice keeps its first place. */
export function sortOf<const Column extends string>(
  columns: readonly Column[],
  options: { readonly default: SortOf<Column>; readonly several?: false; readonly role?: ListRole },
): SearchKey<SortOf<Column>, 'view'> & { readonly sorting: true };
export function sortOf<const Column extends string>(
  columns: readonly Column[],
  options?: { readonly several?: false; readonly role?: ListRole },
): SearchKey<SortOf<Column> | null, 'view'> & { readonly sorting: true };
export function sortOf<const Column extends string>(
  columns: readonly Column[],
  options: { readonly default?: SortOf<Column>[]; readonly several: true; readonly role?: ListRole },
): SearchKey<SortOf<Column>[] | null, 'view'> & { readonly sorting: true };
export function sortOf<const Column extends string>(
  columns: readonly Column[],
  options: {
    readonly default?: SortOf<Column> | SortOf<Column>[];
    readonly several?: boolean;
    readonly role?: ListRole;
  } = {},
): SearchKey<SortOf<Column> | SortOf<Column>[] | null, 'view'> & { readonly sorting: true } {
  const one = sortParser(columns);
  const role = (options.role ?? 'view') as 'view';

  if (options.several !== true) {
    return {
      role,
      sorting: true,
      defaultValue: options.default ?? null,
      parser: createParser<SortOf<Column>>({ parse: one, serialize: (value) => value }),
    };
  }

  return {
    role,
    sorting: true,
    defaultValue: options.default ?? null,
    parser: createParser<SortOf<Column>[]>({
      parse: (value) => {
        const seen = new Set<string>();
        const read: SortOf<Column>[] = [];
        for (const part of value.split(',')) {
          const sort = one(part);
          if (sort === null) continue;
          const column = sort.startsWith('-') ? sort.slice(1) : sort;
          if (seen.has(column)) continue;
          seen.add(column);
          read.push(sort);
        }
        return read.length === 0 ? null : read;
      },
      serialize: (list) => list.join(','),
      eq: sameList,
    }),
  };
}

function pageKey(fixedSize: number | null): PageKey {
  return {
    role: 'view',
    defaultValue: 1,
    paging: { part: 'page', fixedSize },
    parser: createParser<number>({
      parse: (value) => {
        if (!/^\d+$/.test(value)) return null;
        const page = Number(value);
        return page >= 1 && page <= MAX_PAGE ? page : null;
      },
      serialize: String,
    }),
  };
}

/**
 * The page, one-based, and the rows per page. A screen offering a choice of sizes declares `sizes`; a
 * screen with one size declares `size`, and its URL carries no size key.
 */
export function paging<const Size extends number>(options: {
  readonly sizes: readonly Size[];
  readonly default: NoInfer<Size>;
}): { page: PageKey; size: SizeKey<Size> };
export function paging(options: { readonly size: number }): { page: PageKey };
export function paging<const Size extends number>(
  options: { readonly sizes: readonly Size[]; readonly default: Size } | { readonly size: number },
): { page: PageKey; size?: SizeKey<Size> } {
  if ('size' in options) return { page: pageKey(options.size) };

  return {
    page: pageKey(null),
    size: {
      role: 'view',
      defaultValue: options.default,
      paging: { part: 'size', sizes: options.sizes },
      parser: parseAsNumberLiteral(options.sizes),
    },
  };
}

/**
 * The record a sheet or a dialog is open on. `isId` is the screen's own check of the id's shape, and
 * `also` lists words the key may hold besides an id, such as `new`.
 */
export function record<Id extends string, const Also extends string = never>(
  isId: (value: string) => value is Id,
  options: { readonly also?: readonly Also[] } = {},
): SearchKey<Id | Also | null, 'record'> {
  const also: readonly string[] = options.also ?? [];

  return {
    role: 'record',
    defaultValue: null,
    parser: createParser<Id | Also>({
      parse: (value) => {
        if (also.includes(value)) return value as Also;
        // The screen's check, which read promises never throws through.
        try {
          return isId(value) ? value : null;
        } catch {
          return null;
        }
      },
      serialize: (value) => value,
    }),
  };
}

/**
 * A choice that is on or off, written as the word its control is labelled with (`open=now`) rather
 * than as a boolean.
 */
export function flag<Role extends ListRole = 'filter'>(
  word: string,
  options: { readonly role?: Role } = {},
): SearchKey<boolean, Role> {
  return {
    role: (options.role ?? 'filter') as Role,
    defaultValue: false,
    parser: createParser<boolean>({
      parse: (value) => (value === word ? true : null),
      // Empty for off, so a build that turns the flag off reads back as the default, not as `open=now`.
      serialize: (value) => (value ? word : ''),
    }),
  };
}

/**
 * A calendar day, `YYYY-MM-DD`, held as the string and not as a `Date`.
 *
 * Not nuqs's `parseAsIsoDate`: that answers UTC midnight, which formats as the day before in any zone
 * behind UTC. A day has no zone; a screen that needs a `Date` converts at its picker.
 */
export function day<Role extends ListRole = 'filter'>(
  options: { readonly role?: Role } = {},
): SearchKey<string | null, Role> {
  return {
    role: (options.role ?? 'filter') as Role,
    defaultValue: null,
    parser: createParser<string>({
      parse: (value) => {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
        if (match === null) return null;
        const [, year, month, date] = match.map(Number) as [number, number, number, number];
        const read = new Date(Date.UTC(year, month - 1, date));
        // `Date.UTC` rolls 2026-02-30 over into March; a day that rolled over does not exist.
        return read.getUTCMonth() === month - 1 && read.getUTCDate() === date ? value : null;
      },
      serialize: (value) => value,
    }),
  };
}

/** A number between `min` and `max`, which every number key declares; one outside them is clamped. */
export function numeric<Role extends ListRole = 'filter'>(options: {
  readonly min: number;
  readonly max: number;
  readonly integer?: boolean;
  readonly role?: Role;
}): SearchKey<number | null, Role> {
  return {
    role: (options.role ?? 'filter') as Role,
    defaultValue: null,
    parser: createParser<number>({
      parse: (value) => {
        const read = Number(value);
        // Only the spelling `String` writes for the number reads, so `0x10`, `007` and `1e3` are absent, not 16, 7
        // and 1000.
        if (String(read) !== value || !Number.isFinite(read) || (options.integer === true && !Number.isInteger(read)))
          return null;
        return Math.min(options.max, Math.max(options.min, read));
      },
      serialize: String,
    }),
  };
}
