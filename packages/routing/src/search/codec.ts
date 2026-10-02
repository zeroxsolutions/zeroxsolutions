import { createLoader, createSerializer, type ParserMap, type SingleParserBuilder } from 'nuqs/server';
import type { SearchKey, SearchKeys } from './keys.js';

/** A state as the functions here handle it, before the public types narrow it. */
export type Values = Record<string, unknown>;

/** The four shapes a screen holds its search params in. */
export type SearchInput =
  | URLSearchParams
  | URL
  | string
  | Readonly<Record<string, string | readonly string[] | undefined>>;

type AnyKey = SearchKey<unknown>;

/** What every function of a route reads its declarations through, built once by `defineSearch`. */
export interface SearchCodec {
  readonly names: readonly string[];
  readonly declared: ReadonlySet<string>;
  readonly records: readonly string[];
  readonly pageName: string | undefined;
  readonly sizeName: string | undefined;
  keyOf(name: string): AnyKey;
  /** The href of `values` on `base`, keeping what `base` already carries after the declared keys. */
  serialize(base: string, values: Values): string;
  /** The state `params` names. It consumes `params`. */
  stateOf(params: URLSearchParams): Values;
  isDefault(key: AnyKey, value: unknown): boolean;
  /** `value` as the key writes it into the URL. */
  written(key: AnyKey, value: unknown): string;
}

/** `value` run through the key's own parser, so a change is held to the rules a pasted link is. */
export function normalise(key: AnyKey, value: unknown): unknown {
  const parser = key.parser as unknown as {
    parse: (value: string | string[]) => unknown;
    serialize: (value: unknown) => string | string[];
  };
  return parser.parse(parser.serialize(value)) ?? key.defaultValue;
}

/** Any of the four input shapes as one `URLSearchParams`, every value of a repeated key kept. */
export function toParams(input: SearchInput): URLSearchParams {
  if (input instanceof URLSearchParams) return new URLSearchParams(input);
  if (input instanceof URL) return new URLSearchParams(input.search);
  if (typeof input === 'string') return new URLSearchParams(input);

  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(input)) {
    if (value === undefined) continue;
    for (const one of typeof value === 'string' ? [value] : value) params.append(name, one);
  }
  return params;
}

export function createCodec(keys: SearchKeys): SearchCodec {
  const names = Object.keys(keys);
  const declared = new Set(names);
  const keyOf = (name: string): AnyKey => keys[name] as AnyKey;
  const records = names.filter((name) => keyOf(name).role === 'record');

  const parsers = Object.fromEntries(
    names.map((name) => {
      const key = keyOf(name);
      // Both nuqs builders carry `withDefault`; the single one's signature stands for both.
      const parser = key.parser as unknown as SingleParserBuilder<unknown>;
      return [name, key.defaultValue === null ? parser : parser.withDefault(key.defaultValue as object)];
    }),
  ) as ParserMap;
  const load = createLoader(parsers);
  const serializer = createSerializer(parsers, {
    // Declared keys in declaration order, then whatever else the base carried, in its own order.
    processUrlSearchParams: (params) => {
      const ordered = new URLSearchParams();
      for (const name of names) for (const value of params.getAll(name)) ordered.append(name, value);
      for (const [name, value] of params) if (!declared.has(name)) ordered.append(name, value);
      return ordered;
    },
  });

  function isDefault(key: AnyKey, value: unknown): boolean {
    if (value === null || key.defaultValue === null) return value === key.defaultValue;
    return (key.parser.eq as (a: unknown, b: unknown) => boolean)(value, key.defaultValue);
  }

  return {
    names,
    declared,
    records,
    pageName: names.find((name) => keyOf(name).paging?.part === 'page'),
    sizeName: names.find((name) => keyOf(name).paging?.part === 'size'),
    keyOf,
    isDefault,
    serialize: (base, values) => serializer(base, values as never),

    stateOf: (params): Values => {
      for (const name of names) {
        const key = keyOf(name);
        const all = params.getAll(name);
        // A multi parser merges every value itself; a single one takes the first value that reads.
        if (key.parser.type === 'multi' || all.length < 2) continue;
        const readable = all.find((value) => (key.parser.parse as (value: string) => unknown)(value) !== null);
        params.delete(name);
        if (readable !== undefined) params.append(name, readable);
      }

      const state: Values = { ...load(params) };
      const open = records.find((name) => state[name] !== null);
      for (const name of records) if (name !== open) state[name] = null;
      return state;
    },

    written: (key, value): string => {
      const written = (key.parser.serialize as (value: unknown) => string | string[])(value);
      return typeof written === 'string' ? written : written.join(',');
    },
  };
}
