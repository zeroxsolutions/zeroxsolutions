# A Route Bound to Its Read Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `bindQuery<P>()(route, map)` to `@zeroxsolutions/routing/search`, whose `toQuery(state)` answers the `ClientCollectionQuery<P>` a screen hands to `collectionQuery<P>`, with every field, operator, value, sort and offered size checked against the permit list `P`.

**Architecture:** One new module, `src/search/bind-query.ts`, exported from the existing `./search` barrel. It imports `@zeroxsolutions/query` as types only and builds plain objects, so no code of that package is loaded. It reads the route's declarations through a new `keys` member on the route, a `sorting` mark on the `sortOf` key and the offered sizes on the `paging({ sizes })` key, all three added to part 1's unreleased code first.

**Tech Stack:** TypeScript 6.0.3, `@zeroxsolutions/query` 0.7.1 (types), zod 4.3.6 (specs only), vitest 4.1, nx 23.1.1, pnpm.

**Spec:** `docs/specs/2026-10-02-routing-search-query-design.md`

Every block of code below ran in this worktree before the plan was written, against the repository's own `tsconfig`, ESLint (including `@nx/dependency-checks`) and Prettier: the routing gate passed with 73 tests, the built `dist/` held no `*.testing` file and no JavaScript import of `@zeroxsolutions/query` or zod, and a consumer compiled with `declaration: true` exported a binding without TS2883.

## Where this plan departs from the spec

- **`toQuery` sends no sort where the map declares no `sort`,** even when the route has a `sortOf` key. The
  spec's sort rule names only the route's key; without this a map that leaves `sort` out would send
  `{ field: undefined }`.
- **`@zeroxsolutions/query` stays out of `ignoredDependencies`.** The spec says `ignoredDependencies` gains it;
  it does not, because `@nx/dependency-checks` counts the type-only import as a use and the lint passes without
  the entry.
- **`*.testing.ts` files leave the build.** `bind-query.testing.ts` imports zod, a dev dependency, and
  `tsconfig.lib.json` builds every non-spec file into `dist/`. So `tsconfig.lib.json` excludes
  `src/**/*.testing.ts`, `tsconfig.spec.json` includes it, and `@nx/dependency-checks` ignores it with its
  reason beside the entry. Part 1's `define-search.testing.ts` leaves `dist/` with it.
- **Routing's zod resolves to 4.3.6, the copy `@zeroxsolutions/query` resolves, by the fix `fcdeebd`
  made for `server`:** the dev dependency sits at the peer floor `^4.3.6` and its lockfile entry names
  4.3.6. `@cloudflare/vitest-plugin` pins `"zod": "4.4.3"` exactly, so 4.4.3 stays in the lockfile and
  `pnpm install` resolves any new `^4.3.6` to it. With two zod copies the `ZodType` check inside `query`'s
  types fails, so an enum field reads as plain text and a boolean as a string: three type cases went green
  that must be red, and two valid maps went red. `pnpm dedupe` is not the fix: it moves every package to
  4.4.3 and rewrites some 250 lockfile lines.
- **Task 1 aligns `queue` the same way.** Its dev dependency is `^4.4.3` against its peer floor `^4.3.6`,
  the outlier `fcdeebd` fixed in `server`. Nothing in this plan reads `queue`; the user asked for it on
  this branch.
- **`tsconfig.lib.json` references `../query/tsconfig.lib.json`,** which `nx sync` writes once routing
  depends on the package, and without which every nx task stops with "The workspace is out of sync".
- **The barrel exports `QueryBinder`** beside the spec's `QueryMapOf`, `SearchQuery` and `SizeKey`: it is
  `bindQuery`'s return type, so a consumer emitting declarations must be able to name it.
- **A `keys.spec.ts` pins the three marks** part 1 gains, so Task 3 has a test cycle of its own.

## Global Constraints

- `src/search/bind-query.ts` imports `@zeroxsolutions/query` with `import type` only; the built
  `dist/**/*.js` names neither `@zeroxsolutions/query` nor zod.
- `@zeroxsolutions/query` is `"^0.7.1"` in `peerDependencies`, optional in `peerDependenciesMeta`, and
  `"workspace:*"` in `devDependencies`; `zod` is `"^4.3.6"` in `devDependencies`, resolved to 4.3.6.
- `bindQuery` takes no subpath of its own: it is exported from `./search`.
- `toQuery` reads `state` only and never throws. `bindQuery` throws a `RangeError` only for a `maxLimit`
  passed in its map that an offered size exceeds.
- A filter is left out when its key holds `null`, `''`, `[]` or `false`, and sent otherwise, including at
  its default.
- Prettier runs on the files a task touches, never on a folder: `pnpm prettier --write` over
  `packages/routing/src` reformats `src/lib/create-route.spec.ts`, which no task owns.
- The lockfile changes land in commits of their own (`build(queue)`, `chore(routing)`). Every `feat(routing)` commit touches only
  `packages/routing/`.
- Every authored character is ASCII: `LC_ALL=C grep -nP '[^\x00-\x7F]' <files>` prints nothing.
- Commit messages go through a file (`git commit -F <file> -- <paths>`), carry a `Why:`, `Refs: #9`, and a
  `Co-Authored-By:` naming the model that wrote the commit, with `<noreply@anthropic.com>`.
- The pre-commit hook runs the whole repository's gate and takes several minutes: run `git commit` with a
  600000 ms timeout, never `--no-verify`.

## Review Focus

- A map that leaves `sort` out on a route whose sort has a default: no `sort` member, not
  `{ field: undefined }`. Pinned in Task 4.
- A `oneOf` key at its default (`/moderation`'s `status: 'open'`): still sent, because it narrows the read.
  Pinned in Task 4.
- A `numeric` key at `0`: sent, because `0` is a value and not an empty one. Pinned in Task 4.
- `where` answering a condition while every mapped key is empty: the `filter` member holds that condition
  alone. Pinned in Task 4.
- A route that declares no paging: no `offset` or `limit` member at all. Pinned in Task 4.

---

### Task 1: Align queue's zod with its peer floor

**Files:**

- Modify: `packages/queue/package.json`
- Modify: `pnpm-lock.yaml` (the `packages/queue` importer's `zod` entry)

**Interfaces:**

- Consumes: nothing.
- Produces: `packages/queue` resolving `zod@4.3.6`, as every other house package does.

- [ ] **Step 1: Move the dev dependency to the peer floor**

In `packages/queue/package.json`, change `"zod": "^4.4.3"` in `devDependencies` to `"zod": "^4.3.6"`.

- [ ] **Step 2: Point its lockfile entry at 4.3.6**

```bash
python3 - <<'PY'
p = 'pnpm-lock.yaml'
s = open(p).read()
old = "      zod:\n        specifier: ^4.4.3\n        version: 4.4.3\n"
assert s.count(old) == 1, 'the queue importer no longer reads ^4.4.3 / 4.4.3'
open(p, 'w').write(s.replace(old, "      zod:\n        specifier: ^4.3.6\n        version: 4.3.6\n"))
PY
pnpm install --frozen-lockfile
readlink packages/queue/node_modules/zod
```

Expected: `pnpm install` accepts the lockfile, and `readlink` ends in `zod@4.3.6/node_modules/zod`. The
lockfile's own `zod@4.4.3` entries stay: `@cloudflare/vitest-plugin` depends on that exact version.

- [ ] **Step 3: Run queue's gate**

Run: `pnpm nx run-many -t lint typecheck build test --projects=@zeroxsolutions/queue --skip-nx-cache`
Expected: `Successfully ran targets lint, typecheck, build, test for project @zeroxsolutions/queue`, 17
tests.

- [ ] **Step 4: Commit**

```bash
cat > "$TMPDIR/routing-query-0.txt" <<'MSG'
build(queue): align the zod devdependency with its peer floor

Why: left at ^4.4.3 while this package's own peerDependencies.zod and
every sibling stay at ^4.3.6, pnpm resolved queue a second zod, the
outlier fcdeebd removed from server. Nothing crosses types with queue
today, so nothing broke; the next package that does would.

Refs: #9

Co-Authored-By: <the model writing this commit> <noreply@anthropic.com>
MSG
git commit -F "$TMPDIR/routing-query-0.txt" -- packages/queue/package.json pnpm-lock.yaml
```

---

### Task 2: Add the query package and zod for the specs

**Files:**

- Modify: `packages/routing/package.json`
- Modify: `pnpm-lock.yaml` (by `pnpm install`, then one pinned line)
- Modify: `packages/routing/tsconfig.lib.json` (by `nx sync`, if it writes there)

**Interfaces:**

- Consumes: Task 1's lockfile, in which `queue` no longer resolves `zod@4.4.3`.
- Produces: `@zeroxsolutions/query` and `zod@4.3.6` resolvable from `packages/routing/`.

- [ ] **Step 1: Declare the dev dependencies**

In `packages/routing/package.json`, replace the `devDependencies` block with:

```json
  "devDependencies": {
    "@zeroxsolutions/query": "workspace:*",
    "react": "^19.2.8",
    "zod": "^4.3.6"
  }
```

- [ ] **Step 2: Install, then pin zod to the copy query resolves**

Run from the worktree root:

```bash
pnpm install
python3 - <<'EOF'
p = 'pnpm-lock.yaml'
s = open(p).read()
old = "      zod:\n        specifier: ^4.3.6\n        version: 4.4.3\n\n  packages/server:"
new = "      zod:\n        specifier: ^4.3.6\n        version: 4.3.6\n\n  packages/server:"
if old in s:
    open(p, 'w').write(s.replace(old, new, 1))
EOF
pnpm install --frozen-lockfile
readlink packages/routing/node_modules/zod packages/query/node_modules/zod
```

Expected: both `readlink` lines end in `zod@4.3.6/node_modules/zod`. If routing's still names another
version, the python step did not match: open `pnpm-lock.yaml` at the `packages/routing:` importer and set
its `zod` `version:` to `4.3.6` by hand, then rerun `pnpm install --frozen-lockfile`.

- [ ] **Step 3: Sync the project references**

Run: `pnpm nx sync`
Expected: `The workspace was synced successfully!` or that it was already in sync. `git status --short`
then lists `packages/routing/package.json`, `pnpm-lock.yaml`, and possibly
`packages/routing/tsconfig.lib.json` gaining `{ "path": "../query/tsconfig.lib.json" }`.

- [ ] **Step 4: Run the routing gate**

Run: `pnpm nx run-many -t lint typecheck build test --projects=@zeroxsolutions/routing --skip-nx-cache`
Expected: `Successfully ran targets lint, typecheck, build, test for project @zeroxsolutions/routing`, 54
tests.

- [ ] **Step 5: Commit**

```bash
cat > "$TMPDIR/routing-query-1.txt" <<'EOF'
chore(routing): add the query package and zod for the binding's specs

Why: binding a route to its read types the map against query's
permit-list types, and the specs build permit lists with zod. Routing's
zod sits at the peer floor and resolves 4.3.6, the copy query reads, by
the fix fcdeebd made for server: with two copies the ZodType check in
query's types fails and every typed field reads as text. The lockfile
rides in a chore commit of its own.

Refs: #9

Co-Authored-By: <the model writing this commit> <noreply@anthropic.com>
EOF
git add packages/routing/package.json pnpm-lock.yaml
git add packages/routing/tsconfig.lib.json 2>/dev/null || true
git commit -F "$TMPDIR/routing-query-1.txt" -- packages/routing/package.json pnpm-lock.yaml $(git diff --cached --name-only -- packages/routing/tsconfig.lib.json)
```

---

### Task 3: Mark the keys a binding reads

**Files:**

- Modify: `packages/routing/src/search/keys.ts`
- Modify: `packages/routing/src/search/define-search.ts`
- Modify: `packages/routing/src/search/index.ts`
- Test: `packages/routing/src/search/keys.spec.ts`

**Interfaces:**

- Consumes: part 1's `SearchKey`, `PageKey`, `sortOf`, `paging`, `defineSearch`, and the fixture routes
  `places`, `moderation`, `trip` in `define-search.testing.ts`.
- Produces:
  - `SearchKey` gains `readonly sorting?: true`, and its `paging` member's size branch becomes
    `{ readonly part: 'size'; readonly sizes: readonly number[] }`.
  - `export type SizeKey<Size extends number> = SearchKey<Size, 'view'> & { readonly paging: { readonly part: 'size'; readonly sizes: readonly Size[] } }`.
  - Every `sortOf` overload returns `... & { readonly sorting: true }`; `paging({ sizes, default })`
    returns `{ page: PageKey; size: SizeKey<Size> }`.
  - The route `defineSearch` answers gains `readonly keys: Keys`.
  - `./search` exports the type `SizeKey`.

- [ ] **Step 1: Write the failing spec**

Create `packages/routing/src/search/keys.spec.ts`:

```ts
import { moderation, places, trip } from './define-search.testing.js';

describe('the marks bindQuery reads', () => {
  it('carries the declarations a route was defined with', () => {
    expect(Object.keys(places.keys)).toEqual(['q', 'status', 'region', 'sort', 'page', 'size', 'place']);
  });

  it('marks the key sortOf declares, single or several', () => {
    expect(places.keys.sort.sorting).toBe(true);
    expect(trip.keys.sort.sorting).toBe(true);
    expect(places.keys.status.sorting).toBeUndefined();
  });

  it('carries the sizes a size key offers', () => {
    expect(moderation.keys.size.paging).toEqual({ part: 'size', sizes: [10, 20, 50] });
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm nx run @zeroxsolutions/routing:typecheck --skip-nx-cache`
Expected: FAIL, `Property 'keys' does not exist` on `places.keys`.

- [ ] **Step 3: Mark the sort key and carry the sizes**

In `packages/routing/src/search/keys.ts`:

Replace the `paging` member of `SearchKey` with:

```ts
  readonly paging?:
    | { readonly part: 'page'; readonly fixedSize: number | null }
    | { readonly part: 'size'; readonly sizes: readonly number[] };
  /** Marks the key `sortOf()` declares, which `bindQuery` maps through its column table. */
  readonly sorting?: true;
```

Insert after the `PageKey` type:

```ts
/** The size key `paging()` declares where it offers a choice of sizes. */
export type SizeKey<Size extends number> = SearchKey<Size, 'view'> & {
  readonly paging: { readonly part: 'size'; readonly sizes: readonly Size[] };
};
```

In each of the four `sortOf` signatures, append `& { readonly sorting: true }` to the return type, so they
read:

```ts
): SearchKey<SortOf<Column>, 'view'> & { readonly sorting: true };
```

```ts
): SearchKey<SortOf<Column> | null, 'view'> & { readonly sorting: true };
```

```ts
): SearchKey<SortOf<Column>[] | null, 'view'> & { readonly sorting: true };
```

```ts
): SearchKey<SortOf<Column> | SortOf<Column>[] | null, 'view'> & { readonly sorting: true } {
```

In both objects `sortOf` returns, add `sorting: true,` on the line after `role,`.

In `paging`, replace the two return types `{ page: PageKey; size: SearchKey<Size, 'view'> }` and
`{ page: PageKey; size?: SearchKey<Size, 'view'> }` with `{ page: PageKey; size: SizeKey<Size> }` and
`{ page: PageKey; size?: SizeKey<Size> }`, and replace `paging: { part: 'size' },` with:

```ts
      paging: { part: 'size', sizes: options.sizes },
```

- [ ] **Step 4: Put the declarations on the route**

In `packages/routing/src/search/define-search.ts`, make these the first lines inside the `Members` type:

```ts
  /** The declarations the route was defined with. */
  readonly keys: Keys;
```

and in the object `defineSearch` returns, add `keys,` on the line after `...route,`.

- [ ] **Step 5: Export the size key's type**

In `packages/routing/src/search/index.ts`, replace the last line with:

```ts
export type { ListRole, PageKey, SearchKey, SearchKeys, SearchParser, SearchRole, SizeKey, SortOf } from './keys.js';
```

`paging()`'s return type now names `SizeKey`, and a consumer emitting declarations for a route with a
choice of sizes cannot name a type the entry hides.

- [ ] **Step 6: Run it to see it pass**

Run: `pnpm nx run-many -t lint typecheck test --projects=@zeroxsolutions/routing --skip-nx-cache`
Expected: `keys.spec.ts (3 tests)` passing, 57 tests in all, and `Successfully ran targets`.

- [ ] **Step 7: Format, check the characters, commit**

```bash
F="packages/routing/src/search/keys.ts packages/routing/src/search/define-search.ts packages/routing/src/search/index.ts packages/routing/src/search/keys.spec.ts"
pnpm prettier --write $F
LC_ALL=C grep -nP '[^\x00-\x7F]' $F
cat > "$TMPDIR/routing-query-2.txt" <<'EOF'
feat(routing): mark the keys a binding to a read needs

Why: binding a route to its read has to find the sort key and the
size key under whatever names a screen declared them, and the type
has to read the sizes a route offers to compare them with the permit
list's maxLimit. The route now carries its declarations, the sortOf
key a sorting mark, and the size key the sizes it offers.

Refs: #9

Co-Authored-By: <the model writing this commit> <noreply@anthropic.com>
EOF
git add $F
git commit -F "$TMPDIR/routing-query-2.txt" -- $F
```

Expected: the grep prints nothing.

---

### Task 4: Bind a route to its read

**Files:**

- Create: `packages/routing/src/search/bind-query.ts`
- Create: `packages/routing/src/search/bind-query.testing.ts`
- Test: `packages/routing/src/search/bind-query.spec.ts`
- Test: `packages/routing/src/search/bind-query.types.spec.ts`
- Modify: `packages/routing/package.json` (`peerDependencies`, `peerDependenciesMeta`)
- Modify: `packages/routing/tsconfig.lib.json`, `packages/routing/tsconfig.spec.json`
- Modify: `packages/routing/eslint.config.mjs`

**Interfaces:**

- Consumes: from Task 3, the route's `keys`, `SearchKey['sorting']`, `SearchKey['paging']` with `sizes`;
  from part 1, `StateOf<Keys>`, `defineSearch`, `text`, `day`, `oneOf`, `paging`, the fixture routes; from
  `@zeroxsolutions/query` (types), `ClientCollectionQuery`, `ClientFieldsets`, `ClientFilterCondition`,
  `ClientInclude`, `SortableOf`, and in the spec the runtime `collectionQuery`.
- Produces: `bindQuery<P>(): QueryBinder<P>`;
  `type QueryBinder<P> = <Route extends { readonly keys: SearchKeys }>(route: Route & SizesWithin<...>, map: QueryMapOf<KeysOfRoute<Route>, P>) => SearchQuery<KeysOfRoute<Route>, P>`;
  `interface QueryMapOf<Keys, P> { filter?, where?, sort?, fields?, include?, maxLimit? }`;
  `interface SearchQuery<Keys, P> { toQuery(state: StateOf<Keys>): ClientCollectionQuery<P> }`.
  The fixture exports `placeQueryPermits`, `moderationQueryPermits`, `tripStopQueryPermits`.

- [ ] **Step 1: Write the permit lists the specs bind to**

Create `packages/routing/src/search/bind-query.testing.ts`:

```ts
import { z } from 'zod';

/**
 * Permit lists for the routes `define-search.testing.ts` declares, shaped like the ones travel's gateways publish:
 * declared `as const`, each filterable field with its operators and, where it holds a set or a number, its type.
 */
export const placeQueryPermits = {
  maxLimit: 50,
  sortable: ['name', 'province', 'status', 'updatedAt'],
  filterable: {
    name: { operators: ['contains', 'equals'] },
    province: { operators: ['contains'] },
    status: { operators: ['equals', 'in'], type: z.enum(['draft', 'published', 'archived']) },
    publishedOn: { operators: ['equals'], type: z.date() },
  },
  fields: { places: ['name', 'province', 'status', 'updatedAt'] },
  include: ['region'],
} as const;

export const moderationQueryPermits = {
  maxLimit: 50,
  filterable: {
    status: { operators: ['equals'], type: z.enum(['open', 'appealed', 'resolved']) },
    kind: { operators: ['equals', 'in'], type: z.enum(['post', 'comment', 'appeal']) },
  },
} as const;

export const tripStopQueryPermits = {
  sortable: ['name', 'createdAt'],
  filterable: {
    name: { operators: ['contains'] },
    visitDate: { operators: ['equals'], type: z.iso.date() },
    entryCost: { operators: ['lte'], type: z.number() },
    openNow: { operators: ['equals'], type: z.boolean() },
  },
} as const;
```

- [ ] **Step 2: Keep fixtures out of the build**

In `packages/routing/tsconfig.lib.json`, add `"src/**/*.testing.ts",` to `exclude` on the line after
`"src/**/*.test.ts",`. In `packages/routing/tsconfig.spec.json`, add `"src/**/*.testing.ts",` to `include`
on the line after `"src/**/*.spec.ts",`.

In `packages/routing/eslint.config.mjs`, replace the `ignoredFiles` line with:

```js
          ignoredFiles: [
            '{projectRoot}/eslint.config.{js,cjs,mjs,ts,cts,mts}',
            // Spec fixtures, which tsconfig.lib.json leaves out of the build, so what they import is a dev dependency.
            '{projectRoot}/src/**/*.testing.ts',
          ],
```

- [ ] **Step 3: Write the failing specs**

Create `packages/routing/src/search/bind-query.spec.ts`:

```ts
import { collectionQuery } from '@zeroxsolutions/query';
import { createStaticRoute } from '../lib/create-route.js';
import { bindQuery } from './bind-query.js';
import { moderationQueryPermits, placeQueryPermits, tripStopQueryPermits } from './bind-query.testing.js';
import { defineSearch } from './define-search.js';
import { moderation, places, trip } from './define-search.testing.js';
import { text } from './keys.js';

const tripId = { tripId: 'trip_1' };

const placeQuery = bindQuery<typeof placeQueryPermits>()(places, {
  filter: { q: ['name', 'contains'], status: ['status', 'equals'], region: ['province', 'contains'] },
  sort: { place: 'name', region: 'province', status: 'status', updated: 'updatedAt' },
  fields: { places: ['name', 'status'] },
  include: ['region'],
});

const queueQuery = bindQuery<typeof moderationQueryPermits>()(moderation, {
  filter: { status: ['status', 'equals'], type: ['kind', 'in'] },
});

const stopQuery = bindQuery<typeof tripStopQueryPermits>()(trip, {
  filter: {
    from: ['visitDate', 'equals'],
    open: ['openNow', 'equals'],
    price: ['entryCost', 'lte'],
    q: ['name', 'contains'],
  },
  sort: { name: 'name', added: 'createdAt' },
});

describe('toQuery', () => {
  it('leaves out every key that holds nothing and still sends the order, the window and the document', () => {
    expect(placeQuery.toQuery(places.read('').state)).toEqual({
      sort: [{ field: 'updatedAt', direction: 'desc' }],
      offset: 0,
      limit: 10,
      fields: { places: ['name', 'status'] },
      include: ['region'],
    });
  });

  it('sends one condition per key that holds a value, in the order the map names them', () => {
    const { state } = places.read('?region=hue&q=hoi%20an&status=draft');

    expect(placeQuery.toQuery(state).filter).toEqual([
      { field: 'name', operator: 'contains', value: 'hoi an' },
      { field: 'status', operator: 'equals', value: 'draft' },
      { field: 'province', operator: 'contains', value: 'hue' },
    ]);
  });

  it('sends a value equal to its default, which still narrows the read', () => {
    expect(queueQuery.toQuery(moderation.read('').state).filter).toEqual([
      { field: 'status', operator: 'equals', value: 'open' },
    ]);
  });

  it('sends a list as one in, and leaves out an empty one', () => {
    expect(queueQuery.toQuery(moderation.read('?type=comment').state).filter).toEqual([
      { field: 'status', operator: 'equals', value: 'open' },
      { field: 'kind', operator: 'in', value: ['comment'] },
    ]);
  });

  it('sends a flag as true when it is on and leaves it out when it is off', () => {
    expect(stopQuery.toQuery(trip.read(tripId, '?open=now').state).filter).toEqual([
      { field: 'openNow', operator: 'equals', value: true },
    ]);
    expect(stopQuery.toQuery(trip.read(tripId, '').state).filter).toBeUndefined();
  });

  it('sends a number of 0 and a day as they read', () => {
    expect(stopQuery.toQuery(trip.read(tripId, '?price=0&from=2026-10-02').state).filter).toEqual([
      { field: 'visitDate', operator: 'equals', value: '2026-10-02' },
      { field: 'entryCost', operator: 'lte', value: 0 },
    ]);
  });

  it('appends the conditions where answers after the mapped ones', () => {
    const typed = bindQuery<typeof placeQueryPermits>()(places, {
      filter: { status: ['status', 'equals'] },
      where: (state) => (state.q === '' ? [] : [{ field: 'name', operator: 'equals', value: state.q }]),
    });

    expect(typed.toQuery(places.read('?q=hue&status=draft').state).filter).toEqual([
      { field: 'status', operator: 'equals', value: 'draft' },
      { field: 'name', operator: 'equals', value: 'hue' },
    ]);
    expect(typed.toQuery(places.read('?q=hue').state).filter).toEqual([
      { field: 'name', operator: 'equals', value: 'hue' },
    ]);
  });

  it('turns each sort word into its field, descending where a - leads it, in the order the key holds them', () => {
    expect(placeQuery.toQuery(places.read('?sort=place').state).sort).toEqual([{ field: 'name', direction: 'asc' }]);
    expect(stopQuery.toQuery(trip.read(tripId, '?sort=-added,name').state).sort).toEqual([
      { field: 'createdAt', direction: 'desc' },
      { field: 'name', direction: 'asc' },
    ]);
    expect(stopQuery.toQuery(trip.read(tripId, '').state).sort).toBeUndefined();
  });

  it('sends no order where the map declares none, even though the route has a sort key', () => {
    const unsorted = bindQuery<typeof placeQueryPermits>()(places, {});

    expect(unsorted.toQuery(places.read('?sort=place').state)).toEqual({ offset: 0, limit: 10 });
  });

  it('turns the page and size into an offset and a limit, with the fixed size of a route that offers none', () => {
    expect(placeQuery.toQuery(places.read('?page=3&size=20').state)).toMatchObject({ offset: 40, limit: 20 });
    expect(stopQuery.toQuery(trip.read(tripId, '?page=2').state)).toMatchObject({ offset: 20, limit: 20 });
  });

  it('sends no window for a route without paging', () => {
    const notes = defineSearch(
      createStaticRoute('/notes', () => '/notes'),
      { q: text({ max: 20 }) },
    );
    const noteQuery = bindQuery<typeof placeQueryPermits>()(notes, { filter: { q: ['name', 'contains'] } });

    expect(noteQuery.toQuery(notes.read('?q=hue').state)).toEqual({
      filter: [{ field: 'name', operator: 'contains', value: 'hue' }],
    });
  });

  it('is rendered by the query package to the parameters the gateway reads', () => {
    const { state } = places.read('?q=hoi&status=draft&sort=place&page=3&size=20');

    expect(collectionQuery<typeof placeQueryPermits>(placeQuery.toQuery(state))).toEqual({
      'page[offset]': '40',
      'page[limit]': '20',
      sort: 'name',
      'filter[f0][condition][path]': 'name',
      'filter[f0][condition][operator]': 'contains',
      'filter[f0][condition][value]': 'hoi',
      'filter[status]': 'draft',
      'fields[places]': 'name,status',
      include: 'region',
    });
  });
});

describe('bindQuery', () => {
  it('throws where a size the route offers exceeds a maxLimit passed to it', () => {
    expect(() => bindQuery<{ readonly maxLimit: number }>()(places, { maxLimit: 20 })).toThrow(
      new RangeError('sizes 50 exceed maxLimit 20'),
    );
    expect(() => bindQuery<{ readonly maxLimit: number }>()(trip, { maxLimit: 10 })).toThrow(
      new RangeError('sizes 20 exceed maxLimit 10'),
    );
  });

  it('accepts sizes that fit a maxLimit passed to it', () => {
    expect(() => bindQuery<{ readonly maxLimit: number }>()(places, { maxLimit: 50 })).not.toThrow();
  });
});
```

Create `packages/routing/src/search/bind-query.types.spec.ts`:

```ts
import { createStaticRoute } from '../lib/create-route.js';
import { bindQuery } from './bind-query.js';
import { moderationQueryPermits, placeQueryPermits, tripStopQueryPermits } from './bind-query.testing.js';
import { defineSearch } from './define-search.js';
import { moderation, places, trip } from './define-search.testing.js';
import { day, oneOf, paging } from './keys.js';

type Places = typeof placeQueryPermits;

const everyMember = bindQuery<Places>()(places, {
  filter: { q: ['name', 'contains'], region: ['province', 'contains'], status: ['status', 'equals'] },
  where: (state) => (state.q === '' ? [] : [{ field: 'name', operator: 'equals', value: state.q }]),
  sort: { place: 'name', region: 'province', status: 'status', updated: 'updatedAt' },
  fields: { places: ['name', 'status'] },
  include: ['region'],
  maxLimit: 50,
});
const stops = bindQuery<typeof tripStopQueryPermits>()(trip, {
  filter: { from: ['visitDate', 'equals'], open: ['openNow', 'equals'], price: ['entryCost', 'lte'] },
});

// @ts-expect-error - a field the permit list does not filter
bindQuery<Places>()(places, { filter: { q: ['provinse', 'contains'] } });
// @ts-expect-error - an operator the field is not granted
bindQuery<Places>()(places, { filter: { region: ['province', 'equals'] } });
// @ts-expect-error - a list mapped onto an operator taking one value
bindQuery<typeof moderationQueryPermits>()(moderation, { filter: { type: ['kind', 'equals'] } });
// @ts-expect-error - text mapped onto a field holding an enum
bindQuery<Places>()(places, { filter: { q: ['status', 'equals'] } });
// @ts-expect-error - a record key never maps
bindQuery<Places>()(places, { filter: { place: ['name', 'equals'] } });
// @ts-expect-error - the page key never maps
bindQuery<Places>()(places, { filter: { page: ['name', 'equals'] } });
// @ts-expect-error - a key the route does not declare
bindQuery<Places>()(places, { filter: { nope: ['name', 'equals'] } });
bindQuery<Places>()(places, {
  // @ts-expect-error - a sort column mapped onto a field the permit list does not sort by
  sort: { place: 'publishedOn', region: 'province', status: 'status', updated: 'updatedAt' },
});
// @ts-expect-error - a sort column left unmapped
bindQuery<Places>()(places, { sort: { place: 'name', region: 'province', status: 'status' } });
// @ts-expect-error - a where condition on a field the permit list does not filter
bindQuery<Places>()(places, { where: () => [{ field: 'nope', operator: 'equals', value: 'x' }] });

const archive = defineSearch(
  createStaticRoute('/archive', () => '/archive'),
  { status: oneOf(['draft', 'deleted']), on: day() },
);
// @ts-expect-error - an offered value the field's enum does not hold
bindQuery<Places>()(archive, { filter: { status: ['status', 'equals'] } });
// @ts-expect-error - a day onto a field holding a Date
bindQuery<Places>()(archive, { filter: { on: ['publishedOn', 'equals'] } });

const wide = defineSearch(
  createStaticRoute('/wide', () => '/wide'),
  { ...paging({ sizes: [10, 100], default: 10 }) },
);
// @ts-expect-error - a size past the permit list's literal maxLimit
bindQuery<Places>()(wide, {});
// A wide maxLimit cannot be compared in the type; the runtime option covers it.
bindQuery<{ readonly maxLimit: number }>()(wide, {});

describe('the binding types', () => {
  it('cost nothing at runtime', () => {
    void [everyMember, stops];
    expect(true).toBe(true);
  });
});
```

- [ ] **Step 4: Run them to see them fail**

Run: `pnpm nx run @zeroxsolutions/routing:typecheck --skip-nx-cache`
Expected: FAIL, `Cannot find module './bind-query.js'` from both specs.

- [ ] **Step 5: Declare the peer**

In `packages/routing/package.json`, replace the `peerDependencies` and `peerDependenciesMeta` blocks with:

```json
  "peerDependencies": {
    "@zeroxsolutions/query": "^0.7.1",
    "react": "^19.0.0"
  },
  "peerDependenciesMeta": {
    "@zeroxsolutions/query": {
      "optional": true
    },
    "react": {
      "optional": true
    }
  },
```

Optional, because a consumer of `.` or of `defineSearch` alone never needs the package; the `.d.ts` that
names it is skipped under `skipLibCheck`.

- [ ] **Step 6: Write the binding**

Create `packages/routing/src/search/bind-query.ts`:

````ts
import type {
  ClientCollectionQuery,
  ClientFieldsets,
  ClientFilterCondition,
  ClientInclude,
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
  readonly filter?: { readonly [Name in FilterNameOf<Keys>]?: PairFor<P, Present<Keys[Name]>> };
  /** Conditions no single key holds, appended after `filter`'s. */
  readonly where?: (state: StateOf<Keys>) => readonly ClientFilterCondition<P>[];
  readonly sort?: [SortColumnsOf<Keys>] extends [never]
    ? never
    : { readonly [Column in SortColumnsOf<Keys>]: SortableOf<P> };
  readonly fields?: ClientFieldsets<P>;
  readonly include?: readonly ClientInclude<P>[];
  /** The permit list's `maxLimit`, where its type is a wide `number` the type cannot compare. */
  readonly maxLimit?: number;
}

/** A route bound to the collection read whose permit list is `P`. */
export interface SearchQuery<Keys extends SearchKeys, P> {
  /** The read `state` asks for, as the input of the query package's `collectionQuery<P>`. */
  toQuery(state: StateOf<Keys>): ClientCollectionQuery<P>;
}

type Tuple<N extends number, T extends unknown[] = []> = T['length'] extends N ? T : Tuple<N, [...T, unknown]>;
type AtMost<A extends number, B extends number> = Tuple<B> extends [...Tuple<A>, ...unknown[]] ? true : false;

type SizeOf<Keys extends SearchKeys> = {
  [Name in keyof Keys]: Keys[Name] extends { readonly paging: { readonly part: 'size' } } ? ValueOf<Keys[Name]> : never;
}[keyof Keys];

/** `false` where any of `Sizes` exceeds `Max`, each size compared on its own. */
type EachAtMost<Sizes extends number, Max extends number> = Sizes extends number ? AtMost<Sizes, Max> : never;

/**
 * `unknown` where every offered size fits a literal `maxLimit`, and a named error where one does not. A route offering
 * no choice of sizes has none to compare, and a wide `maxLimit` cannot be compared; both pass.
 */
type SizesWithin<Keys extends SearchKeys, P> = P extends { readonly maxLimit: infer Max extends number }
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
  return value === null || value === '' || value === false || (Array.isArray(value) && value.length === 0);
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
        if (sort !== null && sort !== undefined) {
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
````

- [ ] **Step 7: Run them to see them pass**

Run: `pnpm nx run-many -t lint typecheck build test --projects=@zeroxsolutions/routing --skip-nx-cache`
Expected: `bind-query.spec.ts (14 tests)` and `bind-query.types.spec.ts (1 test)` passing, 72 tests in all,
and `Successfully ran targets lint, typecheck, build, test`. A `@ts-expect-error` that Prettier moved off the
line it guards shows up here as `Unused '@ts-expect-error' directive`: put the directive on the line
directly above the property that errs, as the sort case does.

- [ ] **Step 8: Check the build output**

```bash
rm -rf packages/routing/dist
pnpm nx run @zeroxsolutions/routing:build --skip-nx-cache
ls packages/routing/dist/search | grep testing
grep -rlE "zeroxsolutions/query|'zod'" packages/routing/dist | grep '\.js$'
```

Expected: both greps print nothing. `dist/search/bind-query.d.ts` names `@zeroxsolutions/query`, which is
the type reference the peer exists for.

- [ ] **Step 9: Format, check the characters, commit**

```bash
F="packages/routing/src/search/bind-query.ts packages/routing/src/search/bind-query.testing.ts packages/routing/src/search/bind-query.spec.ts packages/routing/src/search/bind-query.types.spec.ts packages/routing/package.json packages/routing/tsconfig.lib.json packages/routing/tsconfig.spec.json packages/routing/eslint.config.mjs"
pnpm prettier --write $F
LC_ALL=C grep -nP '[^\x00-\x7F]' $F
cat > "$TMPDIR/routing-query-3.txt" <<'EOF'
feat(routing): bind a route to the collection read it asks for

Why: four travel screens hand-write the map from their URL state onto
the gateway's collection query, and only the condition literals are
checked. bindQuery checks every field, operator, value and sort column
against the permit list, and every offered size against its maxLimit,
and toQuery answers what collectionQuery takes. Spec fixtures leave
the build, since the binding's fixture imports zod.

Refs: #9

Co-Authored-By: <the model writing this commit> <noreply@anthropic.com>
EOF
git add $F
git commit -F "$TMPDIR/routing-query-3.txt" -- $F
```

Expected: the grep prints nothing.

---

### Task 5: Export the binding from `./search`

**Files:**

- Modify: `packages/routing/src/search/index.ts`
- Test: `packages/routing/src/search/index.spec.ts`
- Modify: `packages/routing/README.md`

**Interfaces:**

- Consumes: `bindQuery`, `QueryBinder`, `QueryMapOf`, `SearchQuery` from Task 4.
- Produces: `@zeroxsolutions/routing/search` exporting `bindQuery` and those three types.

- [ ] **Step 1: Write the failing spec**

Create `packages/routing/src/search/index.spec.ts`:

```ts
vi.mock('@zeroxsolutions/query', () => {
  throw new Error('the search subpath loaded the query package');
});

describe('the search subpath', () => {
  it('binds a route to a read without loading the query package', async () => {
    const entry = await import('./index.js');

    expect(Object.keys(entry).sort()).toEqual([
      'bindQuery',
      'day',
      'defineSearch',
      'flag',
      'listOf',
      'numeric',
      'oneOf',
      'paging',
      'record',
      'sortOf',
      'text',
    ]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm nx run @zeroxsolutions/routing:test --skip-nx-cache`
Expected: FAIL in `index.spec.ts`: the received list lacks `'bindQuery'`.

- [ ] **Step 3: Export the binding**

In `packages/routing/src/search/index.ts`, insert as the first two lines:

```ts
export { bindQuery } from './bind-query.js';
export type { QueryBinder, QueryMapOf, SearchQuery } from './bind-query.js';
```

- [ ] **Step 4: Run it to see it pass, and see it turn red on a runtime import**

Run: `pnpm nx run-many -t lint typecheck test --projects=@zeroxsolutions/routing --skip-nx-cache`
Expected: 73 tests passing.

Then append `import '@zeroxsolutions/query';` to `packages/routing/src/search/bind-query.ts` and run
`pnpm nx run @zeroxsolutions/routing:test --skip-nx-cache`.
Expected: FAIL in `index.spec.ts` with `the search subpath loaded the query package`. Remove the line, and
confirm `git diff --stat packages/routing/src/search/bind-query.ts` prints nothing.

- [ ] **Step 5: Add the example to the README**

In `packages/routing/README.md`, insert before `## API reference`:

````md
### Binding a route to its read

`bindQuery` maps a route's state onto the collection read a gateway permits. Each field, operator, value
and sort column is checked against the permit list, imported as a type, and `toQuery` answers what
`collectionQuery` from `@zeroxsolutions/query` takes:

```ts
import { collectionQuery } from '@zeroxsolutions/query';
import { createStaticRoute } from '@zeroxsolutions/routing';
import { bindQuery, defineSearch, oneOf, paging, text } from '@zeroxsolutions/routing/search';

// In an app: import type { placeQueryPermits } from '<the gateway>/schema';
const permits = {
  maxLimit: 50,
  filterable: { name: { operators: ['contains'] }, status: { operators: ['equals'] } },
} as const;

const places = defineSearch(
  createStaticRoute('/places', () => '/places'),
  {
    q: text({ max: 200 }),
    status: oneOf(['draft', 'published']),
    ...paging({ sizes: [10, 20, 50], default: 10 }),
  },
);
const placeQuery = bindQuery<typeof permits>()(places, {
  filter: { q: ['name', 'contains'], status: ['status', 'equals'] },
});

collectionQuery<typeof permits>(placeQuery.toQuery(places.read('?status=draft&page=2').state));
// { 'page[offset]': '10', 'page[limit]': '10', 'filter[status]': 'draft' }
```

`@zeroxsolutions/query` is an optional peer: only a screen that calls `bindQuery` installs it.
````

- [ ] **Step 6: Run the README example by hand, and compile a consumer that exports a binding**

```bash
S="$TMPDIR/routing-query-consumer"
rm -rf "$S" && mkdir -p "$S/src" "$S/node_modules/@zeroxsolutions"
W="$(pwd)"
ln -s "$W/packages/routing" "$S/node_modules/@zeroxsolutions/routing"
ln -s "$W/packages/query" "$S/node_modules/@zeroxsolutions/query"
ln -s "$W/packages/query/node_modules/zod" "$S/node_modules/zod"
pnpm nx run-many -t build --projects=@zeroxsolutions/routing,@zeroxsolutions/query --skip-nx-cache
cat > "$S/tsconfig.json" <<'EOF'
{ "compilerOptions": { "strict": true, "module": "esnext", "moduleResolution": "bundler", "target": "es2022", "declaration": true, "outDir": "out", "rootDir": "src", "lib": ["es2022", "dom"], "skipLibCheck": true, "types": [] }, "include": ["src"] }
EOF
cat > "$S/src/routes.ts" <<'EOF'
import { collectionQuery } from '@zeroxsolutions/query';
import { createStaticRoute } from '@zeroxsolutions/routing';
import { bindQuery, defineSearch, oneOf, paging, text } from '@zeroxsolutions/routing/search';

const permits = {
  maxLimit: 50,
  filterable: { name: { operators: ['contains'] }, status: { operators: ['equals'] } },
} as const;

export const places = defineSearch(createStaticRoute('/places', () => '/places'), {
  q: text({ max: 200 }),
  status: oneOf(['draft', 'published']),
  ...paging({ sizes: [10, 20, 50], default: 10 }),
});
export const placeQuery = bindQuery<typeof permits>()(places, {
  filter: { q: ['name', 'contains'], status: ['status', 'equals'] },
});

console.log(JSON.stringify(collectionQuery<typeof permits>(placeQuery.toQuery(places.read('?status=draft&page=2').state))));
EOF
node node_modules/typescript/bin/tsc -p "$S/tsconfig.json" && echo '{"type":"module"}' > "$S/out/package.json" && node "$S/out/routes.js"
```

Expected: `tsc` prints nothing (no TS2883 for the exported binding), and node prints
`{"page[offset]":"10","page[limit]":"10","filter[status]":"draft"}`.

- [ ] **Step 7: Run the whole gate, check the characters, commit**

```bash
F="packages/routing/src/search/index.ts packages/routing/src/search/index.spec.ts packages/routing/README.md"
pnpm prettier --write $F
LC_ALL=C grep -nP '[^\x00-\x7F]' packages/routing/src/search/index.ts packages/routing/src/search/index.spec.ts
pnpm nx run-many -t lint typecheck build test --skip-nx-cache
cat > "$TMPDIR/routing-query-4.txt" <<'EOF'
feat(routing): export the binding from the search subpath

Why: a screen binds the route it declared with defineSearch, so the
binding belongs on the entry it already imports, and a second entry
would serve the same consumers. A spec pins that the subpath never
loads the query package, which is a type-only, optional peer.

Refs: #9

Co-Authored-By: <the model writing this commit> <noreply@anthropic.com>
EOF
git add $F
git commit -F "$TMPDIR/routing-query-4.txt" -- $F
```

Expected: the grep prints nothing (the README's pre-existing em dashes are outside the grep), and the gate
ends with `Successfully ran targets lint, typecheck, build, test` for every project.

---

### Task 6: Open the stacked pull request

**Files:** none.

- [ ] **Step 1: Read what the release would do, without releasing**

Run: `pnpm nx release version --projects=@zeroxsolutions/routing --dry-run`
Expected: `@zeroxsolutions/routing` alone, with its next version. Record it. Nothing is published.

- [ ] **Step 2: Stop for the user's go**

Pushing the branch and opening the pull request are outward-facing: ask before either. With the go:

```bash
git push -u origin feat/routing-search-query
gh pr create --base feat/routing-search --title "feat(routing): bind a route to the read it asks for" --body-file "$TMPDIR/routing-query-pr.md"
```

The body names part 2 of #9, the spec and plan paths, the risk surface (a shared package's public
surface: `bindQuery` on `./search`, a new optional peer), the version the dry run printed with "Nothing is
published by this PR", `Refs #9`, and ends with the Claude Code attribution line. The base moves to
`master` once #19 merges.
