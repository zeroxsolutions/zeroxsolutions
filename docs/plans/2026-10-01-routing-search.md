# A Route's Search Params Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@zeroxsolutions/routing/search`, whose `defineSearch` adds typed search params to a route the root entry builds: `read`, `build`, `reset`, `isFiltered`, `lastPage`, `fromForm` and `carried`, over nine key kinds.

**Architecture:** One new folder, `packages/routing/src/search/`, published as the `./search` subpath. Each key kind is a nuqs parser carrying its role and default (`keys.ts`); `codec.ts` builds one nuqs loader and serializer per route; one module per member (`read.ts`, `build.ts`, `reset.ts`, `form.ts`, `paging.ts`) does the work, and `define-search.ts` wires them onto the route and owns the public types. The root entry does not import the folder.

**Tech Stack:** TypeScript 6.0.3, nuqs 2.10.1 (`nuqs/server`), path-to-regexp 8, vitest 4.1, nx 23.1.1, pnpm.

**Spec:** `docs/specs/2026-10-01-routing-search-design.md`

Every line of code below ran in a scratch copy against nuqs 2.10.1 before this plan was written: `tsc` strict with this repo's `tsconfig.base.json` flags, ESLint with `@typescript-eslint/explicit-function-return-type`, Prettier with this repo's `.prettierrc`, and 44 passing cases.

## Where this plan departs from the spec

- **React is an optional peer and a dev dependency, and the lint rule ignores it.** The spec makes React a
  peer. `@nx/dependency-checks` reports a declared peer that no file imports as obsolete, and `routing`
  imports no React itself; `nuqs/server` does. `packages/realtime-client` sets the precedent for all
  three: `"react": "^19.0.0"` as a peer marked optional, `"react": "^19.2.8"` in `devDependencies`, and
  an `ignoredDependencies` entry with its reason beside it. Optional, because a consumer of the root entry
  alone loads no React.
- **The folder holds `codec.ts` and `define-search.testing.ts` besides the modules the spec's test table
  names.** `codec.ts` is the loader, the serializer and the per-key lookups every member shares, built
  once per route. `define-search.testing.ts` is the shared fixture `naming-a-declaration` puts beside
  `define-search.ts`: the three routes every spec reads (travel's places list and moderation queue, and a
  dynamic route carrying the kinds no screen uses yet), and one id of each kind, checked by the route's
  own guard rather than cast, as `writing-unit-tests` asks of a fixture.
- **The spec's `read-build.spec.ts` is `define-search.round-trip.spec.ts`.** `naming-a-declaration` puts
  a spec beside its module and qualifies it by aspect; no module is named `read-build`, and the round
  trip runs through the route `defineSearch` answers.
- **The public types include `AnyRoute`, `PageKey`, `SearchParser`, `SearchInput`, `ListRole` and
  `SortOf`** beside the six the spec names. Each appears in a published signature, so declaration emit
  needs it exported.

## Global Constraints

- The root entry `.` stays `createStaticRoute`, `createDynamicRoute`, `isMatch` and their two types, and
  imports nothing from `src/search/`.
- `nuqs` is `"^2.10.1"` in `dependencies`. `react` is `"^19.0.0"` in `peerDependencies`, optional.
- `read` never throws, takes no promise and does no I/O.
- Every `text` declares `max`; every `numeric` declares `min` and `max`.
- A page that is not an integer from 1 to 1,000,000 reads as 1. A number outside its bounds is clamped.
- Several values are one key with a raw comma. A space is written `+`. Defaults are never written.
- A `feat(routing)` commit touches only `packages/routing/`. The lockfile change lands in its own `chore`
  commit first.
- Every authored character is ASCII. Run `LC_ALL=C grep -nP '[^\x00-\x7F]' <files>` before each commit.
- Commit messages go through a file (`git commit -F`), name their paths, end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, and carry `Refs: #9`.
- The pre-commit hook runs `pnpm nx run-many -t lint typecheck build test` over the whole repo. Never skip
  it.

## Review Focus

- A Next.js page's record holding `''`, `[]` or `['', 'hue']` for a key: each reads as if the URL said
  nothing, or as its first readable value. Pinned in Task 2.
- An undeclared key whose value carries a comma or a space (`utm_campaign=a,b c`): `canonicalHref` keeps
  it, and reading that href back keeps it too. Pinned in Task 2.
- A state carrying a property the route does not declare, such as one spread from an older screen's
  state: `build` writes only declared keys. Pinned in Task 3.
- A change that empties a list (`{ type: [] }`): the key leaves the URL. Pinned in Task 3.
- A multipart form holding a file beside its text fields: `fromForm` reads the text and ignores the file.
  Pinned in Task 4.

---

### Task 1: Add nuqs and the React peer

**Files:**

- Modify: `packages/routing/package.json`
- Modify: `packages/routing/eslint.config.mjs`
- Modify: `pnpm-lock.yaml` (by `pnpm install`)

**Interfaces:**

- Consumes: nothing.
- Produces: `nuqs/server` resolvable from `packages/routing/src/`, and React installed for its specs.

- [ ] **Step 1: Declare the dependencies**

In `packages/routing/package.json`, replace the `dependencies` block with:

```json
  "dependencies": {
    "nuqs": "^2.10.1",
    "path-to-regexp": "^8.3.0",
    "tslib": "^2.3.0"
  },
  "peerDependencies": {
    "react": "^19.0.0"
  },
  "peerDependenciesMeta": {
    "react": {
      "optional": true
    }
  },
  "devDependencies": {
    "react": "^19.2.8"
  }
```

- [ ] **Step 2: Tell the dependency check why React is declared**

In `packages/routing/eslint.config.mjs`, replace the `'@nx/dependency-checks'` entry with:

```js
      '@nx/dependency-checks': [
        'error',
        {
          ignoredFiles: ['{projectRoot}/eslint.config.{js,cjs,mjs,ts,cts,mts}'],
          // nuqs/server imports React and declares it a peer, so the app's React is the one it must read; no file here imports 'react' itself.
          ignoredDependencies: ['react'],
        },
      ],
```

- [ ] **Step 3: Install**

Run from the worktree root: `pnpm install`
Expected: the lockfile gains `nuqs@2.10.1` and `react` under `packages/routing`, and the command ends with
no `ERR_PNPM`.

- [ ] **Step 4: Run the routing gate**

Run: `pnpm nx run-many -t lint typecheck build test --projects=@zeroxsolutions/routing --skip-nx-cache`
Expected: `Successfully ran targets lint, typecheck, build, test for project @zeroxsolutions/routing`.

- [ ] **Step 5: Commit**

```bash
cat > /tmp/routing-msg-1.txt <<'EOF'
chore(routing): add nuqs and the React peer it reads

Why: the search subpath builds its parsers, loader and serializer on
nuqs/server, which imports React. A chore commit of its own carries the
lockfile, so no release-triggering commit touches a file outside the
package.

Refs: #9

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git add packages/routing/package.json packages/routing/eslint.config.mjs pnpm-lock.yaml
git commit -F /tmp/routing-msg-1.txt -- packages/routing/package.json packages/routing/eslint.config.mjs pnpm-lock.yaml
```

---

### Task 2: Read a URL into a state

**Files:**

- Create: `packages/routing/src/search/keys.ts`
- Create: `packages/routing/src/search/codec.ts`
- Create: `packages/routing/src/search/read.ts`
- Create: `packages/routing/src/search/define-search.ts`
- Create: `packages/routing/src/search/define-search.testing.ts`
- Test: `packages/routing/src/search/read.spec.ts`

**Interfaces:**

- Consumes: `StaticRoute`, `createStaticRoute`, `createDynamicRoute` from `src/lib/create-route.ts`.
- Produces:
  - `keys.ts`: `text`, `oneOf`, `listOf`, `sortOf`, `paging`, `record`, `flag`, `day`, `numeric`; types
    `SearchKey<Value, Role>`, `SearchKeys`, `SearchRole`, `ListRole`, `SearchParser`, `PageKey`,
    `SortOf<Column>`.
  - `codec.ts`: `type Values = Record<string, unknown>`, `type SearchInput`, `interface SearchCodec`
    (`names`, `declared`, `records`, `pageName`, `sizeName`, `keyOf`, `serialize(base, values)`,
    `stateOf(params)`, `isDefault(key, value)`, `written(key, value)`), `createCodec(keys)`,
    `normalise(key, value)`, `toParams(input)`.
  - `read.ts`: `readSearch(codec, path, input): ReadValues`.
  - `define-search.ts`: `defineSearch(route, keys)` returning the route with `read`; types `StateOf`,
    `ReadOf`, `AnyRoute`, `SearchRoute`, `SearchState`, `SearchRead`.
  - `define-search.testing.ts`: `places`, `moderation`, `trip`; `PLACE_ID`, `POST_ID`, `COMMENT_ID`;
    `PlaceId`, `PostId`, `CommentId`.

- [ ] **Step 1: Write the key kinds**

Create `packages/routing/src/search/keys.ts`:

```ts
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
  readonly paging?: { readonly part: 'page'; readonly fixedSize: number | null } | { readonly part: 'size' };
}

/** The page key `paging()` declares, which `lastPage` is offered on. */
export type PageKey = SearchKey<number, 'view'> & {
  readonly paging: { readonly part: 'page'; readonly fixedSize: number | null };
};

/** A route's declarations, keyed by the name each takes in the URL. */
export type SearchKeys = Readonly<Record<string, SearchKey<unknown>>>;

/** A sort on one column: the column's word, with `-` ahead of it for descending. */
export type SortOf<Column extends string> = Column | `-${Column}`;

/**
 * The highest page a screen reads. Past it a page was typed rather than walked to, and `(page - 1) *
 * size` stops being an offset any database reads.
 */
const MAX_PAGE = 1_000_000;

function sameList<Item>(a: readonly Item[], b: readonly Item[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/** Free text, trimmed and cut at `max`, which every text key declares because the URL is typed by anyone. */
export function text<Role extends ListRole = 'filter'>(options: {
  readonly max: number;
  readonly role?: Role;
}): SearchKey<string, Role> {
  return {
    role: (options.role ?? 'filter') as Role,
    defaultValue: '',
    parser: createParser<string>({
      parse: (value) => {
        // Trimmed again after the cut, which can leave a space at the new end.
        const read = value.trim().slice(0, options.max).trim();
        return read === '' ? null : read;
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
): SearchKey<SortOf<Column>, 'view'>;
export function sortOf<const Column extends string>(
  columns: readonly Column[],
  options?: { readonly several?: false; readonly role?: ListRole },
): SearchKey<SortOf<Column> | null, 'view'>;
export function sortOf<const Column extends string>(
  columns: readonly Column[],
  options: { readonly default?: SortOf<Column>[]; readonly several: true; readonly role?: ListRole },
): SearchKey<SortOf<Column>[] | null, 'view'>;
export function sortOf<const Column extends string>(
  columns: readonly Column[],
  options: {
    readonly default?: SortOf<Column> | SortOf<Column>[];
    readonly several?: boolean;
    readonly role?: ListRole;
  } = {},
): SearchKey<SortOf<Column> | SortOf<Column>[] | null, 'view'> {
  const one = sortParser(columns);
  const role = (options.role ?? 'view') as 'view';

  if (options.several !== true) {
    return {
      role,
      defaultValue: options.default ?? null,
      parser: createParser<SortOf<Column>>({ parse: one, serialize: (value) => value }),
    };
  }

  return {
    role,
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
}): { page: PageKey; size: SearchKey<Size, 'view'> };
export function paging(options: { readonly size: number }): { page: PageKey };
export function paging<const Size extends number>(
  options: { readonly sizes: readonly Size[]; readonly default: Size } | { readonly size: number },
): { page: PageKey; size?: SearchKey<Size, 'view'> } {
  if ('size' in options) return { page: pageKey(options.size) };

  return {
    page: pageKey(null),
    size: {
      role: 'view',
      defaultValue: options.default,
      paging: { part: 'size' },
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
      serialize: () => word,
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
        // `Number('')` and `Number(' ')` are 0, which nobody typed.
        if (value.trim() === '') return null;
        const read = Number(value);
        if (!Number.isFinite(read) || (options.integer === true && !Number.isInteger(read))) return null;
        return Math.min(options.max, Math.max(options.min, read));
      },
      serialize: String,
    }),
  };
}
```

- [ ] **Step 2: Write the fixture routes the specs read**

Create `packages/routing/src/search/define-search.testing.ts`:

```ts
import { createDynamicRoute, createStaticRoute } from '../lib/create-route.js';
import { defineSearch } from './define-search.js';
import { day, flag, listOf, numeric, oneOf, paging, record, sortOf, text } from './keys.js';

export type PlaceId = `place_${string}`;
export type PostId = `post_${string}`;
export type CommentId = `comment_${string}`;

const isPlaceId = (value: string): value is PlaceId => /^place_[0-9a-z]+$/.test(value);
const isPostId = (value: string): value is PostId => /^post_[0-9a-z]+$/.test(value);
const isCommentId = (value: string): value is CommentId => /^comment_[0-9a-z]+$/.test(value);

function checked<Id extends string>(isId: (value: string) => value is Id, value: string): Id {
  if (!isId(value)) throw new Error(`${value} is not an id this fixture's routes read`);
  return value;
}

// Each id passes the guard its route reads it with, so no spec casts a string into one.
export const PLACE_ID = checked(isPlaceId, 'place_01k');
export const POST_ID = checked(isPostId, 'post_1');
export const COMMENT_ID = checked(isCommentId, 'comment_1');

/** Travel's back-office places list: text filters, a status, a column sort, a choice of sizes, a sheet. */
export const places = defineSearch(
  createStaticRoute('/places', () => '/places'),
  {
    q: text({ max: 20 }),
    status: oneOf(['draft', 'published', 'archived']),
    region: text({ max: 20 }),
    sort: sortOf(['place', 'region', 'status', 'updated'], { default: '-updated' }),
    ...paging({ sizes: [10, 20, 50], default: 10 }),
    place: record(isPlaceId, { also: ['new'] }),
  },
);

/** Travel's moderation queue: a tab with a default, a facet list, and two record keys for one sheet. */
export const moderation = defineSearch(
  createStaticRoute('/moderation', () => '/moderation'),
  {
    status: oneOf(['open', 'appealed', 'resolved'], { default: 'open' }),
    type: listOf(['post', 'comment']),
    ...paging({ sizes: [10, 20, 50], default: 10 }),
    post: record(isPostId),
    comment: record(isCommentId),
  },
);

/** A dynamic route carrying the kinds no travel screen uses yet, with a fixed page size. */
export const trip = defineSearch(
  createDynamicRoute<{ tripId: string }>('/trips/:tripId', ({ tripId }) => `/trips/${tripId}`),
  {
    from: day(),
    open: flag('now'),
    price: numeric({ min: 0, max: 1000, integer: true }),
    sort: sortOf(['name', 'added'], { several: true }),
    q: text({ max: 20, role: 'view' }),
    ...paging({ size: 20 }),
  },
);
```

- [ ] **Step 3: Write the failing read spec**

Create `packages/routing/src/search/read.spec.ts`:

```ts
import { createStaticRoute } from '../lib/create-route.js';
import { defineSearch } from './define-search.js';
import { record } from './keys.js';
import { moderation, places, trip } from './define-search.testing.js';

const tripId = { tripId: 'trip_1' };

describe('read', () => {
  it('reads every declared key, defaulting each one the URL leaves out', () => {
    expect(places.read('').state).toEqual({
      q: '',
      status: null,
      region: '',
      sort: '-updated',
      page: 1,
      size: 10,
      place: null,
    });
  });

  it('reads an unreadable value as its default rather than refusing the link', () => {
    const { state } = places.read('?status=bogus&sort=price&page=abc&size=25&place=nope');

    expect(state).toMatchObject({ status: null, sort: '-updated', page: 1, size: 10, place: null });
  });

  it('reads a page outside 1 to 1,000,000 as page 1', () => {
    expect(places.read('?page=0').state.page).toBe(1);
    expect(places.read('?page=-5').state.page).toBe(1);
    expect(places.read('?page=1000001').state.page).toBe(1);
    expect(places.read('?page=1000000').state.page).toBe(1_000_000);
  });

  it('trims text and cuts it at its declared maximum', () => {
    expect(places.read('?q=%20%20hoi%20an%20%20').state.q).toBe('hoi an');
    expect(places.read(`?q=${'a'.repeat(30)}`).state.q).toBe('a'.repeat(20));
  });

  it('merges a list across repeated keys and commas, in the order its values are declared', () => {
    expect(moderation.read('?type=comment&type=post,post,zzz').state.type).toEqual(['post', 'comment']);
  });

  it('takes the first readable value of a repeated single-value key', () => {
    expect(places.read('?status=bogus&status=draft&status=archived').state.status).toBe('draft');
  });

  it('reads empty values in a Next.js record as if the URL said nothing', () => {
    expect(places.read({ q: '', status: [], region: ['', 'hue'] }).state).toMatchObject({
      q: '',
      status: null,
      region: 'hue',
    });
  });

  it('keeps the record declared first when the URL opens two', () => {
    const { state } = moderation.read('?comment=comment_2&post=post_1');

    expect(state).toMatchObject({ post: 'post_1', comment: null });
  });

  it('reads a record word the route allows besides an id', () => {
    expect(places.read('?place=new').state.place).toBe('new');
  });

  it('reads the kinds no screen uses yet', () => {
    expect(trip.read(tripId, '?from=2026-02-03&open=now&price=12&sort=name,-added').state).toEqual({
      from: '2026-02-03',
      open: true,
      price: 12,
      sort: ['name', '-added'],
      q: '',
      page: 1,
    });
  });

  it('reads a day that does not exist, a flag in another word and a fraction where an integer is due as defaults', () => {
    expect(trip.read(tripId, '?from=2026-02-30&open=true&price=12.5').state).toMatchObject({
      from: null,
      open: false,
      price: null,
    });
  });

  it('clamps a number to the nearer bound and keeps the first place of a column sorted twice', () => {
    expect(trip.read(tripId, '?price=5000&sort=name,-name,added').state).toMatchObject({
      price: 1000,
      sort: ['name', 'added'],
    });
  });

  it('reads the record a Next.js page receives, URLSearchParams, a URL and a query string alike', () => {
    const expected = places.read('?q=hoi&status=draft').state;

    expect(places.read({ q: 'hoi', status: ['draft'], region: undefined }).state).toEqual(expected);
    expect(places.read(new URLSearchParams('q=hoi&status=draft')).state).toEqual(expected);
    expect(places.read(new URL('https://example.com/places?q=hoi&status=draft')).state).toEqual(expected);
  });

  it('reads an id the screen check throws on as no record, rather than throwing', () => {
    const throwing = (value: string): value is `item_${string}` => {
      throw new Error(`cannot check ${value}`);
    };
    const items = defineSearch(
      createStaticRoute('/items', () => '/items'),
      { item: record(throwing) },
    );

    expect(items.read('?item=item_1').state.item).toBeNull();
  });

  it('says a declared key repeated, and nothing else does', () => {
    expect(places.read('?status=draft&status=archived').repeated).toBe(true);
    expect(places.read('?status=draft&utm_source=a&utm_source=b').repeated).toBe(false);
    expect(places.read('?sort=-updated&q=%20hoi%20').repeated).toBe(false);
  });

  it('keeps the keys the route does not declare after the canonical state, in the order they arrived', () => {
    const { canonicalHref } = places.read('?utm_source=mail&status=draft&status=archived&gclid=x1&page=99');

    expect(canonicalHref).toBe('/places?status=draft&page=99&utm_source=mail&gclid=x1');
  });

  it('keeps an undeclared value with a comma and a space through the canonical href and back', () => {
    const { canonicalHref } = places.read('?utm_campaign=a,b c&q=x');

    expect(canonicalHref).toBe('/places?q=x&utm_campaign=a,b+c');
    expect(new URLSearchParams(canonicalHref.split('?')[1]).get('utm_campaign')).toBe('a,b c');
  });

  it('builds the canonical href of a dynamic route on its path', () => {
    expect(trip.read(tripId, '?open=now').canonicalHref).toBe('/trips/trip_1?open=now');
  });
});
```

- [ ] **Step 4: Run it to see it fail**

Run: `pnpm nx run @zeroxsolutions/routing:test --skip-nx-cache`
Expected: FAIL, `Failed to load url ./define-search.js` (the module does not exist yet).

- [ ] **Step 5: Write the codec**

Create `packages/routing/src/search/codec.ts`:

```ts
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
```

- [ ] **Step 6: Write the read**

Create `packages/routing/src/search/read.ts`:

```ts
import { toParams, type SearchCodec, type SearchInput, type Values } from './codec.js';

export interface ReadValues {
  readonly state: Values;
  readonly canonicalHref: string;
  readonly repeated: boolean;
}

/** The state `input` names on `path`, the href to redirect to, and whether a declared key repeated. */
export function readSearch(codec: SearchCodec, path: string, input: SearchInput): ReadValues {
  const params = toParams(input);
  const repeated = codec.names.some((name) => params.getAll(name).length > 1);
  const undeclared = new URLSearchParams([...params].filter(([name]) => !codec.declared.has(name)));
  const state = codec.stateOf(params);
  const base = undeclared.size === 0 ? path : `${path}?${undeclared.toString()}`;

  return { state, canonicalHref: codec.serialize(base, state), repeated };
}
```

- [ ] **Step 7: Write `defineSearch` with `read`**

Create `packages/routing/src/search/define-search.ts`:

````ts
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
````

The `@example` shows `build(state, changes)`, which Task 3 adds; until then the example is ahead of the
code by one task and nothing compiles it.

- [ ] **Step 8: Run it to see it pass**

Run: `pnpm nx run-many -t test typecheck lint --projects=@zeroxsolutions/routing --skip-nx-cache`
Expected: `read.spec.ts (18 tests)` passing, and `Successfully ran targets test, typecheck, lint`.

- [ ] **Step 9: Format and check the characters**

Run: `pnpm prettier --write packages/routing/src/search && LC_ALL=C grep -nP '[^\x00-\x7F]' packages/routing/src/search/*.ts`
Expected: Prettier lists the six files; the grep prints nothing.

- [ ] **Step 10: Commit**

```bash
cat > /tmp/routing-msg-2.txt <<'EOF'
feat(routing): read a route's search params into a typed state

Why: six travel screens each hand-write the reader for their URL, and
the copies disagree on repeated keys and on what an unreadable value
reads as. read takes the four shapes a screen holds its params in,
never throws, and keeps undeclared keys such as utm_* in the href a
page redirects to.

Refs: #9

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git add packages/routing/src/search
git commit -F /tmp/routing-msg-2.txt -- packages/routing/src/search/keys.ts packages/routing/src/search/codec.ts packages/routing/src/search/read.ts packages/routing/src/search/define-search.ts packages/routing/src/search/define-search.testing.ts packages/routing/src/search/read.spec.ts
```

---

### Task 3: Build an href and reset a screen

**Files:**

- Create: `packages/routing/src/search/build.ts`
- Create: `packages/routing/src/search/reset.ts`
- Modify: `packages/routing/src/search/define-search.ts`
- Test: `packages/routing/src/search/build.spec.ts`
- Test: `packages/routing/src/search/reset.spec.ts`
- Test: `packages/routing/src/search/define-search.round-trip.spec.ts`

**Interfaces:**

- Consumes: `SearchCodec`, `Values`, `normalise` from `codec.ts`; `places`, `moderation`, `trip`,
  `PLACE_ID` from `define-search.testing.ts`.
- Produces: `applyChanges(codec, state, changes?)`, `buildSearch(codec, path, state, changes?)` in
  `build.ts`; `resetSearch(codec, path, state)`, `isFiltered(codec, state)` in `reset.ts`; on the route,
  `build()`, `build(state, changes?)`, `reset(state)`, `isFiltered(state)`, with `params` first on a
  dynamic route; the type `SearchChanges<Route>`.

- [ ] **Step 1: Write the failing specs**

Create `packages/routing/src/search/build.spec.ts`:

```ts
import { COMMENT_ID, moderation, PLACE_ID, places, trip } from './define-search.testing.js';
import type { SearchState } from './define-search.js';

const listed: SearchState<typeof places> = {
  q: 'hoi',
  status: null,
  region: '',
  sort: 'place',
  page: 5,
  size: 50,
  place: null,
};

describe('build', () => {
  it('answers the bare path with no state', () => {
    expect(places.build()).toBe('/places');
    expect(trip.build({ tripId: 'trip_1' })).toBe('/trips/trip_1');
  });

  it('writes declared keys in declaration order and leaves every default out', () => {
    expect(places.build(listed)).toBe('/places?q=hoi&sort=place&page=5&size=50');
    expect(places.build(places.read('').state)).toBe('/places');
  });

  it('writes only declared keys from a state that carries more', () => {
    expect(places.build({ ...listed, extra: 'kept from an older screen' } as typeof listed)).toBe(places.build(listed));
  });

  it('writes several values as one key with a raw comma, and a space as +', () => {
    const queue = moderation.read('').state;

    expect(moderation.build(queue, { type: ['post', 'comment'] })).toBe('/moderation?type=post,comment');
    expect(places.build(listed, { q: 'hoi an' })).toBe('/places?q=hoi+an&sort=place&size=50');
  });

  it('takes a key out of the URL when a change empties its list', () => {
    expect(moderation.build(moderation.read('?type=post').state, { type: [] })).toBe('/moderation');
  });

  it('goes to page 1 when a filter or view value changes, and keeps the page when none does', () => {
    expect(places.build(listed, { status: 'draft' })).toBe('/places?q=hoi&status=draft&sort=place&size=50');
    expect(places.build(listed, { size: 20 })).toBe('/places?q=hoi&sort=place&size=20');
    expect(places.build(listed, { sort: 'place' })).toBe('/places?q=hoi&sort=place&page=5&size=50');
  });

  it('takes a page the changes name over the reset', () => {
    expect(places.build(listed, { status: 'draft', page: 3 })).toBe(
      '/places?q=hoi&status=draft&sort=place&page=3&size=50',
    );
  });

  it('keeps the page when a record opens or closes', () => {
    const open = places.build(listed, { place: PLACE_ID });

    expect(open).toBe('/places?q=hoi&sort=place&page=5&size=50&place=place_01k');
    expect(places.build({ ...listed, place: 'new' }, { place: null })).toBe('/places?q=hoi&sort=place&page=5&size=50');
  });

  it('closes every other record when one opens', () => {
    const reading = moderation.read('?post=post_1').state;

    expect(moderation.build(reading, { comment: COMMENT_ID })).toBe('/moderation?comment=comment_1');
  });

  it('holds a change to the rules a pasted link is read by', () => {
    expect(places.build(listed, { q: '  hue  ', page: 0 })).toBe('/places?q=hue&sort=place&size=50');
    expect(moderation.build(moderation.read('').state, { type: ['comment', 'post', 'post'] })).toBe(
      '/moderation?type=post,comment',
    );
  });

  it('puts a key back to its default when the change is null', () => {
    expect(places.build({ ...listed, status: 'draft' }, { status: null })).toBe('/places?q=hoi&sort=place&size=50');
  });

  it('builds on a dynamic route path', () => {
    const state = trip.read({ tripId: 'trip_1' }, '').state;

    expect(trip.build({ tripId: 'trip_1' }, state, { open: true, from: '2026-10-01' })).toBe(
      '/trips/trip_1?from=2026-10-01&open=now',
    );
  });
});
```

Create `packages/routing/src/search/reset.spec.ts`:

```ts
import type { SearchState } from './define-search.js';
import { moderation, places, trip } from './define-search.testing.js';

const filtered: SearchState<typeof places> = {
  q: 'hoi',
  status: 'draft',
  region: 'hue',
  sort: 'place',
  page: 5,
  size: 50,
  place: 'new',
};

describe('reset', () => {
  it('clears every filter, keeps every view key, closes the record and goes to page 1', () => {
    expect(places.reset(filtered)).toBe('/places?sort=place&size=50');
  });

  it('keeps a text key declared as a view', () => {
    const state = trip.read({ tripId: 'trip_1' }, '?q=hoi&open=now&page=3').state;

    expect(trip.reset({ tripId: 'trip_1' }, state)).toBe('/trips/trip_1?q=hoi');
  });
});

describe('isFiltered', () => {
  it('answers whether any filter differs from its default', () => {
    expect(places.isFiltered(filtered)).toBe(true);
    expect(places.isFiltered(places.read('?sort=place&size=50&page=2&place=new').state)).toBe(false);
    expect(moderation.isFiltered(moderation.read('?status=appealed').state)).toBe(true);
  });
});
```

Create `packages/routing/src/search/define-search.round-trip.spec.ts`:

```ts
import { moderation, places, trip } from './define-search.testing.js';

const tripId = { tripId: 'trip_1' };

describe('read and build', () => {
  it.each(['?q=hoi+an&status=draft&sort=place&page=3&size=20', '?place=new', '?place=place_01k&region=hue'])(
    'reads back the state it built for places%s',
    (query) => {
      const { state } = places.read(query);

      expect(places.read(places.build(state).split('?')[1] ?? '').state).toEqual(state);
    },
  );

  it.each(['?type=comment,post&page=2', '?status=resolved&comment=comment_1'])(
    'reads back the state it built for moderation%s',
    (query) => {
      const { state } = moderation.read(query);

      expect(moderation.read(moderation.build(state).split('?')[1] ?? '').state).toEqual(state);
    },
  );

  it('reads back the state it built for a dynamic route with several sorts', () => {
    const { state } = trip.read(tripId, '?from=2026-10-01&open=now&price=10&sort=-added,name&q=hoi');

    expect(trip.read(tripId, trip.build(tripId, state).split('?')[1] ?? '').state).toEqual(state);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm nx run @zeroxsolutions/routing:typecheck --skip-nx-cache`
Expected: FAIL, `Property 'reset' does not exist` and `Expected 0 arguments, but got 1` on `places.build(listed)`.

- [ ] **Step 3: Write the build**

Create `packages/routing/src/search/build.ts`:

```ts
import { normalise, type SearchCodec, type Values } from './codec.js';

/**
 * `state` with `changes` applied: each change normalised, page 1 where a filter or view value really
 * changed and no page was named, and every other record closed where one opens.
 */
export function applyChanges(codec: SearchCodec, state: Values, changes: Values = {}): Values {
  const next: Values = { ...state };
  let listChanged = false;

  for (const [name, change] of Object.entries(changes)) {
    if (!codec.declared.has(name)) continue;
    const key = codec.keyOf(name);
    const value = change === null ? key.defaultValue : normalise(key, change);
    const same = codec.isDefault({ ...key, defaultValue: state[name] }, value);

    if (key.role !== 'record' && key.paging?.part !== 'page' && !same) listChanged = true;
    next[name] = value;
    if (key.role === 'record' && value !== null) {
      for (const other of codec.records) if (other !== name) next[other] = null;
    }
  }

  if (listChanged && codec.pageName !== undefined && !(codec.pageName in changes)) next[codec.pageName] = 1;
  return next;
}

/** The href of `state` on `path`, with `changes` applied. */
export function buildSearch(codec: SearchCodec, path: string, state: Values, changes?: Values): string {
  return codec.serialize(path, applyChanges(codec, state, changes));
}
```

- [ ] **Step 4: Write the reset**

Create `packages/routing/src/search/reset.ts`:

```ts
import type { SearchCodec, Values } from './codec.js';

/** The href of `state` with every filter cleared, every record closed and the first page. */
export function resetSearch(codec: SearchCodec, path: string, state: Values): string {
  const cleared: Values = { ...state };
  for (const name of codec.names) {
    const key = codec.keyOf(name);
    if (key.role !== 'view' || key.paging?.part === 'page') cleared[name] = key.defaultValue;
  }
  return codec.serialize(path, cleared);
}

/** Whether any filter of `state` differs from its default, which is when a screen offers Reset. */
export function isFiltered(codec: SearchCodec, state: Values): boolean {
  return codec.names.some((name) => {
    const key = codec.keyOf(name);
    return key.role === 'filter' && !codec.isDefault(key, state[name]);
  });
}
```

- [ ] **Step 5: Add them to the route**

In `packages/routing/src/search/define-search.ts`:

Replace the import of `codec.js` with these three lines, keeping the others:

```ts
import { buildSearch } from './build.js';
import { createCodec, type SearchInput, type Values } from './codec.js';
```

and add after the import of `read.js`:

```ts
import { isFiltered, resetSearch } from './reset.js';
```

Insert after the `StateOf` type:

```ts
/** A partial state for `build`, in which `null` puts a key back to its default and closes a record. */
export type ChangesOf<Keys extends SearchKeys> = { readonly [Name in keyof Keys]?: ValueOf<Keys[Name]> | null };
```

Replace the `Members` type with:

```ts
type Members<Keys extends SearchKeys, Params extends unknown[]> = {
  build(...args: [...Params, state: StateOf<Keys>, changes?: ChangesOf<Keys>]): string;
  read(...args: [...Params, searchParams: SearchInput]): ReadOf<Keys>;
  reset(...args: [...Params, state: StateOf<Keys>]): string;
  isFiltered(state: StateOf<Keys>): boolean;
};
```

Replace the two branches of `SearchRoute` with:

```ts
    ? Omit<Route, 'build'> & { build(params: Params): string } & Members<Keys, [params: Params]>
    : Omit<Route, 'build'> & { build(): string } & Members<Keys, []>;
```

Insert after the `SearchState` type:

```ts
/** The partial state a route's `build` takes as its changes. */
export type SearchChanges<Route> = ChangesOf<KeysOf<Route>>;
```

Replace the returned object with:

```ts
return {
  ...route,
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
  isFiltered: (state: Values): boolean => isFiltered(codec, state),
};
```

- [ ] **Step 6: Run them to see them pass**

Run: `pnpm nx run-many -t test typecheck lint --projects=@zeroxsolutions/routing --skip-nx-cache`
Expected: `build.spec.ts (12 tests)`, `reset.spec.ts (3 tests)`, `define-search.round-trip.spec.ts (6 tests)` and
`read.spec.ts (18 tests)` passing, and `Successfully ran targets test, typecheck, lint`.

- [ ] **Step 7: Format, check the characters, commit**

```bash
pnpm prettier --write packages/routing/src/search
LC_ALL=C grep -nP '[^\x00-\x7F]' packages/routing/src/search/*.ts
cat > /tmp/routing-msg-3.txt <<'EOF'
feat(routing): build a route's href from a state, and reset it

Why: each screen hand-writes the href of a filter, a page and an open
sheet, and Reset already means three different things across them.
build writes declared keys in declaration order with defaults left out,
goes to page 1 only when a filter or view value changes, and closes the
other records when one opens. reset clears filters by role and keeps
the sort and the size.

Refs: #9

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git add packages/routing/src/search
git commit -F /tmp/routing-msg-3.txt -- packages/routing/src/search/build.ts packages/routing/src/search/reset.ts packages/routing/src/search/define-search.ts packages/routing/src/search/build.spec.ts packages/routing/src/search/reset.spec.ts packages/routing/src/search/define-search.round-trip.spec.ts
```

The grep prints nothing.

---

### Task 4: Forms and the last page

**Files:**

- Create: `packages/routing/src/search/form.ts`
- Create: `packages/routing/src/search/paging.ts`
- Modify: `packages/routing/src/search/define-search.ts`
- Test: `packages/routing/src/search/form.spec.ts`
- Test: `packages/routing/src/search/paging.spec.ts`

**Interfaces:**

- Consumes: `SearchCodec`, `Values` from `codec.ts`; `places`, `trip` from `define-search.testing.ts`.
- Produces: `fromForm(codec, path, formData)`, `carried(codec, state, except?)` in `form.ts`;
  `lastPage(codec, state, total)` in `paging.ts`; on the route, `fromForm(formData)`,
  `carried(state, { except })` and, only where `paging` is declared, `lastPage(state, total)`.

- [ ] **Step 1: Write the failing specs**

Create `packages/routing/src/search/form.spec.ts`:

```ts
import type { SearchState } from './define-search.js';
import { places, trip } from './define-search.testing.js';

function formOf(entries: Array<[string, string]>): FormData {
  const form = new FormData();
  for (const [name, value] of entries) form.append(name, value);
  return form;
}

describe('fromForm', () => {
  it('reads only what the form holds, by the rules a link is read by, on page 1', () => {
    const form = formOf([
      ['q', '  hoi  '],
      ['status', 'draft'],
      ['sort', 'place'],
      ['page', '4'],
      ['submit', 'Filter'],
    ]);

    expect(places.fromForm(form)).toBe('/places?q=hoi&status=draft&sort=place');
  });

  it('reads the text of a multipart form and ignores its file', () => {
    const form = formOf([['q', 'hoi']]);
    form.append('photo', new Blob(['a']), 'photo.jpg');

    expect(places.fromForm(form)).toBe('/places?q=hoi');
  });

  it('builds on a dynamic route path', () => {
    expect(trip.fromForm({ tripId: 'trip_1' }, formOf([['open', 'now']]))).toBe('/trips/trip_1?open=now');
  });
});

describe('carried', () => {
  const state: SearchState<typeof places> = {
    q: 'hoi',
    status: 'draft',
    region: '',
    sort: 'place',
    page: 5,
    size: 50,
    place: 'new',
  };

  it('answers every key off its default as the URL writes it, without the page or the record', () => {
    expect(places.carried(state)).toEqual([
      ['q', 'hoi'],
      ['status', 'draft'],
      ['sort', 'place'],
      ['size', '50'],
    ]);
  });

  it('leaves out the keys the form already holds', () => {
    expect(places.carried(state, { except: ['q'] })).toEqual([
      ['status', 'draft'],
      ['sort', 'place'],
      ['size', '50'],
    ]);
  });

  it('carries the same href a link to the state names, once the form adds what it holds', () => {
    const hidden = places.carried(state, { except: ['q'] });

    expect(places.fromForm(formOf([['q', 'hoi'], ...hidden]))).toBe(places.build(state, { page: 1, place: null }));
  });
});
```

Create `packages/routing/src/search/paging.spec.ts`:

```ts
import { places, trip } from './define-search.testing.js';

describe('lastPage', () => {
  it('answers the last page a total fills at the chosen size', () => {
    const state = places.read('?size=20').state;

    expect(places.lastPage(state, 0)).toBe(1);
    expect(places.lastPage(state, 20)).toBe(1);
    expect(places.lastPage(state, 21)).toBe(2);
  });

  it('uses the fixed size of a route that offers no choice', () => {
    expect(trip.lastPage(trip.read({ tripId: 'trip_1' }, '').state, 41)).toBe(3);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm nx run @zeroxsolutions/routing:typecheck --skip-nx-cache`
Expected: FAIL, `Property 'fromForm' does not exist`, `Property 'carried' does not exist` and
`Property 'lastPage' does not exist`.

- [ ] **Step 3: Write the form functions**

Create `packages/routing/src/search/form.ts`:

```ts
import type { SearchCodec, Values } from './codec.js';

/**
 * The href a GET form names on `path`: only what the form holds, read by the rules a link is read by,
 * on the first page. A browser submitting the form before the page hydrates names the same href.
 */
export function fromForm(codec: SearchCodec, path: string, formData: FormData): string {
  const params = new URLSearchParams();
  for (const [name, value] of formData) if (typeof value === 'string') params.append(name, value);

  const state = codec.stateOf(params);
  if (codec.pageName !== undefined) state[codec.pageName] = 1;
  return codec.serialize(path, state);
}

/**
 * The keys a form carries as hidden inputs: every key off its default, written as the URL writes it,
 * except the page, which a submit resets, every record, which a filter change closes, and `except`.
 */
export function carried(codec: SearchCodec, state: Values, except: readonly string[] = []): Array<[string, string]> {
  return codec.names
    .filter((name) => {
      const key = codec.keyOf(name);
      return (
        key.role !== 'record' &&
        key.paging?.part !== 'page' &&
        !except.includes(name) &&
        !codec.isDefault(key, state[name])
      );
    })
    .map((name): [string, string] => [name, codec.written(codec.keyOf(name), state[name])]);
}
```

- [ ] **Step 4: Write the last page**

Create `packages/routing/src/search/paging.ts`:

```ts
import type { SearchCodec, Values } from './codec.js';

/** The last page `total` rows fill at the state's size, and never less than 1. */
export function lastPage(codec: SearchCodec, state: Values, total: number): number {
  const page = codec.pageName === undefined ? undefined : codec.keyOf(codec.pageName).paging;
  const fixed = page?.part === 'page' ? page.fixedSize : null;
  const size = codec.sizeName === undefined ? (fixed ?? 1) : (state[codec.sizeName] as number);
  return Math.max(1, Math.ceil(total / size));
}
```

- [ ] **Step 5: Add them to the route**

In `packages/routing/src/search/define-search.ts`:

Add after the import of `codec.js`:

```ts
import { carried, fromForm } from './form.js';
```

and after the import of `keys.js`:

```ts
import { lastPage } from './paging.js';
```

Insert before the `Members` type:

```ts
type HasPaging<Keys extends SearchKeys> = {
  [Name in keyof Keys]: Keys[Name] extends { readonly paging: { readonly part: 'page' } } ? true : never;
}[keyof Keys] extends never
  ? false
  : true;
```

Replace the `Members` type with:

```ts
type Members<Keys extends SearchKeys, Params extends unknown[]> = {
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
```

In the returned object, after the `reset` member, insert:

```ts
    fromForm: (...args: unknown[]): string => {
      const [path, [formData]] = split(args);
      return fromForm(codec, path, formData as FormData);
    },
```

and after the `isFiltered` member, insert:

```ts
    carried: (state: Values, options: { readonly except?: readonly string[] } = {}): Array<[string, string]> =>
      carried(codec, state, options.except),
    lastPage: (state: Values, total: number): number => lastPage(codec, state, total),
```

- [ ] **Step 6: Run them to see them pass**

Run: `pnpm nx run-many -t test typecheck lint --projects=@zeroxsolutions/routing --skip-nx-cache`
Expected: `form.spec.ts (6 tests)` and `paging.spec.ts (2 tests)` passing beside the earlier specs, and
`Successfully ran targets test, typecheck, lint`.

- [ ] **Step 7: Format, check the characters, commit**

```bash
pnpm prettier --write packages/routing/src/search
LC_ALL=C grep -nP '[^\x00-\x7F]' packages/routing/src/search/*.ts
cat > /tmp/routing-msg-4.txt <<'EOF'
feat(routing): name a GET form's href and a list's last page

Why: a search form must name the same href whether the browser submits
it before the page hydrates or the page pushes it after, which needs
the other keys carried as hidden inputs and read back by the rules a
link is read by. Three back-office screens also hand-write the page
count their past-the-end redirect uses.

Refs: #9

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git add packages/routing/src/search
git commit -F /tmp/routing-msg-4.txt -- packages/routing/src/search/form.ts packages/routing/src/search/paging.ts packages/routing/src/search/define-search.ts packages/routing/src/search/form.spec.ts packages/routing/src/search/paging.spec.ts
```

The grep prints nothing.

---

### Task 5: Publish the subpath

**Files:**

- Create: `packages/routing/src/search/index.ts`
- Create: `packages/routing/src/search/define-search.types.spec.ts`
- Create: `packages/routing/src/index.spec.ts`
- Modify: `packages/routing/package.json` (`exports`)
- Modify: `packages/routing/README.md`

**Interfaces:**

- Consumes: everything Tasks 2 to 4 produce.
- Produces: `@zeroxsolutions/routing/search` exporting `defineSearch`, `day`, `flag`, `listOf`, `numeric`,
  `oneOf`, `paging`, `record`, `sortOf`, `text`, and the types `AnyRoute`, `ListRole`, `PageKey`,
  `SearchChanges`, `SearchInput`, `SearchKey`, `SearchKeys`, `SearchParser`, `SearchRead`, `SearchRole`,
  `SearchRoute`, `SearchState`, `SortOf`.

- [ ] **Step 1: Write the failing type spec and root-entry spec**

Create `packages/routing/src/search/define-search.types.spec.ts`:

```ts
import { createStaticRoute } from '../lib/create-route.js';
import { defineSearch, type SearchState } from './index.js';
import { text } from './index.js';
import { COMMENT_ID, moderation, PLACE_ID, places, POST_ID } from './define-search.testing.js';

type Places = SearchState<typeof places>;
type Moderation = SearchState<typeof moderation>;

const listed: Places = {
  q: '',
  status: 'draft',
  region: '',
  sort: '-place',
  page: 1,
  size: 20,
  place: PLACE_ID,
};
const created: Places = { ...listed, place: 'new' };
const post: Moderation = { status: 'open', type: [], page: 1, size: 10, post: POST_ID, comment: null };
const comment: Moderation = { ...post, post: null, comment: COMMENT_ID };

// @ts-expect-error - a value the route does not offer
places.build(listed, { status: 'publishd' });
// @ts-expect-error - a key the route does not declare
places.build(listed, { stauts: 'draft' });
// @ts-expect-error - a size the route does not offer
places.build(listed, { size: 25 });
// @ts-expect-error - two records open at once
const both: Moderation = { ...post, comment: COMMENT_ID };
// @ts-expect-error - a bare string where the place id or a declared word is due
const bare: Places = { ...listed, place: 'somewhere' };
// @ts-expect-error - a text key without its maximum
text({});
const unpaged = defineSearch(
  createStaticRoute('/notes', () => '/notes'),
  { q: text({ max: 20 }) },
);
const lastPageOfUnpaged = (): number =>
  // @ts-expect-error - a route that declares no paging has no last page
  unpaged.lastPage(unpaged.read('').state, 1);

describe('the search types', () => {
  it('cost nothing at runtime', () => {
    void [listed, created, post, comment, both, bare, lastPageOfUnpaged];
    expect(true).toBe(true);
  });
});
```

Create `packages/routing/src/index.spec.ts`:

```ts
vi.mock('nuqs/server', () => {
  throw new Error('the root entry loaded nuqs');
});

describe('the root entry', () => {
  it('builds and matches routes without loading the search subpath', async () => {
    const entry = await import('./index.js');

    expect(Object.keys(entry).sort()).toEqual(['createDynamicRoute', 'createStaticRoute', 'isMatch']);
  });
});
```

- [ ] **Step 2: Run them to see the type spec fail**

Run: `pnpm nx run @zeroxsolutions/routing:typecheck --skip-nx-cache`
Expected: FAIL, `Cannot find module './index.js'` from `define-search.types.spec.ts`.

- [ ] **Step 3: Write the subpath's barrel**

Create `packages/routing/src/search/index.ts`:

```ts
export { defineSearch } from './define-search.js';
export type { AnyRoute, SearchChanges, SearchRead, SearchRoute, SearchState } from './define-search.js';
export type { SearchInput } from './codec.js';
export { day, flag, listOf, numeric, oneOf, paging, record, sortOf, text } from './keys.js';
export type { ListRole, PageKey, SearchKey, SearchKeys, SearchParser, SearchRole, SortOf } from './keys.js';
```

- [ ] **Step 4: Run them to see them pass, and see the root-entry spec turn red when it should**

Run: `pnpm nx run-many -t test typecheck lint --projects=@zeroxsolutions/routing --skip-nx-cache`
Expected: every spec passing, including `index.spec.ts (1 test)` and
`define-search.types.spec.ts (1 test)`.

Then append `export * from './search/index.js';` to `packages/routing/src/index.ts` and run
`pnpm nx run @zeroxsolutions/routing:test --skip-nx-cache`.
Expected: FAIL in `index.spec.ts` with `the root entry loaded nuqs`. Remove the line again, and confirm
`git diff --stat packages/routing/src/index.ts` prints nothing.

- [ ] **Step 5: Publish the subpath in the entry map**

In `packages/routing/package.json`, replace the `exports` block with:

```json
  "exports": {
    "./package.json": "./package.json",
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "default": "./dist/index.js"
    },
    "./search": {
      "types": "./dist/search/index.d.ts",
      "import": "./dist/search/index.js",
      "default": "./dist/search/index.js"
    }
  },
```

- [ ] **Step 6: Check the build output and the side-effects field**

Run:

```bash
rm -rf packages/routing/dist
pnpm nx run @zeroxsolutions/routing:build --skip-nx-cache
ls packages/routing/dist/search/index.js packages/routing/dist/search/index.d.ts
grep -rl nuqs packages/routing/dist --include='*.js' | grep -v '/search/'
grep -rnE "^import '|^[a-zA-Z_$][A-Za-z0-9_$.]*\(" packages/routing/src --include='*.ts' | grep -v '\.spec\.\|\.testing\.'
```

Expected: both `ls` paths print; the first `grep` prints nothing, so no file outside `dist/search/` names
nuqs; the second `grep` prints nothing, so no shipped module runs at import and `"sideEffects": false`
stays.

- [ ] **Step 7: Add the quickstart to the README**

In `packages/routing/README.md`, insert before `## API reference`:

````md
## Search params

`@zeroxsolutions/routing/search` declares a route's search params beside its path. `read` turns a URL
into a typed state, and `build` turns a state back into the one href it names:

```ts
import { createStaticRoute } from '@zeroxsolutions/routing';
import { defineSearch, oneOf, paging, text } from '@zeroxsolutions/routing/search';

const places = defineSearch(
  createStaticRoute('/places', () => '/places'),
  {
    q: text({ max: 200 }),
    status: oneOf(['draft', 'published']),
    ...paging({ sizes: [10, 20, 50], default: 10 }),
  },
);

const { state } = places.read('?q=hoi&page=3');
places.build(state, { status: 'draft' }); // '/places?q=hoi&status=draft'
places.reset(state); // '/places'
```

The subpath builds on nuqs, which imports React. The root entry imports neither.
````

- [ ] **Step 8: Run the README example by hand**

Run from the worktree root:

```bash
mkdir -p /tmp/routing-readme && cat > /tmp/routing-readme/example.mjs <<'EOF'
import { createStaticRoute } from '@zeroxsolutions/routing';
import { defineSearch, oneOf, paging, text } from '@zeroxsolutions/routing/search';

const places = defineSearch(createStaticRoute('/places', () => '/places'), {
  q: text({ max: 200 }),
  status: oneOf(['draft', 'published']),
  ...paging({ sizes: [10, 20, 50], default: 10 }),
});

const { state } = places.read('?q=hoi&page=3');
console.log(places.build(state, { status: 'draft' }));
console.log(places.reset(state));
EOF
cp /tmp/routing-readme/example.mjs packages/routing/example.mjs
node packages/routing/example.mjs
rm packages/routing/example.mjs
```

Expected:

```
/places?q=hoi&status=draft
/places
```

The script runs from inside the package so `@zeroxsolutions/routing` resolves to this package's own
`exports` map, which is the check that `./search` resolves as published.

- [ ] **Step 9: Run the whole gate, check the characters, commit**

```bash
pnpm prettier --write packages/routing/src packages/routing/README.md
LC_ALL=C grep -nP '[^\x00-\x7F]' packages/routing/src/search/*.ts packages/routing/src/index.spec.ts packages/routing/README.md packages/routing/package.json
pnpm nx run-many -t lint typecheck build test --skip-nx-cache
cat > /tmp/routing-msg-5.txt <<'EOF'
feat(routing): publish the search subpath

Why: travel's screens need defineSearch from the package, and the root
entry's consumers that read no search params, such as marketing-site,
must not load nuqs or React for it. A spec pins that the root never
loads nuqs.

Refs: #9

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git add packages/routing/src/search/index.ts packages/routing/src/search/define-search.types.spec.ts packages/routing/src/index.spec.ts packages/routing/package.json packages/routing/README.md
git commit -F /tmp/routing-msg-5.txt -- packages/routing/src/search/index.ts packages/routing/src/search/define-search.types.spec.ts packages/routing/src/index.spec.ts packages/routing/package.json packages/routing/README.md
```

Expected: the grep prints nothing, and the gate ends with `Successfully ran targets lint, typecheck,
build, test` for every project.

---

### Task 6: Open the pull request

**Files:** none.

- [ ] **Step 1: Read what the release would do, without releasing**

Run: `pnpm nx release --projects=@zeroxsolutions/routing --dry-run`
Expected: the versioning half names `@zeroxsolutions/routing` alone, with its next version. Record that
version for the PR body. Do not run it without `--dry-run`: publishing to npm happens after merge, and
only when the user says so.

- [ ] **Step 2: Push and open the pull request**

```bash
git push -u origin feat/routing-search
cat > /tmp/routing-pr.md <<'EOF'
## What

`@zeroxsolutions/routing/search`: `defineSearch` adds a route's search params to the route, over nine
key kinds, with `read`, `build`, `reset`, `isFiltered`, `lastPage`, `fromForm` and `carried`. First of
the three parts of #9; the spec is `docs/specs/2026-10-01-routing-search-design.md` and the plan is
`docs/plans/2026-10-01-routing-search.md`.

## Why

Six travel screens hand-write the module that reads and builds their URL, 955 lines between them, and
the copies disagree on repeated keys, Reset and the sort grammar.

## Risk surface

- [ ] Infrastructure
- [ ] Database schema or a migration
- [ ] Client-facing contract
- [x] A shared/published package's public surface: a new subpath and a new runtime dependency, `nuqs`
- [ ] Deployment config, bindings, or secrets

The root entry is unchanged, and `src/index.spec.ts` fails if it ever loads nuqs.

## Release

`nx release --dry-run` names `@zeroxsolutions/routing` alone, at <the version the dry run printed>.
Nothing is published by this PR.

Refs #9

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
gh pr create --title "feat(routing): declare a route's search params" --body-file /tmp/routing-pr.md
```

Replace `<the version the dry run printed>` with the version Step 1 recorded before running `gh pr create`.

Expected: `gh` prints the PR URL.
