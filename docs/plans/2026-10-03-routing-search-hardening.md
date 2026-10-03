# Search Route Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the three defects of #22: offered sizes past query's default cap, a route whose pattern and `build` disagree on params, and `numeric`/`lastPage` reading or answering values no screen writes.

**Architecture:** `query` exports the cap its parser and schema default to; `routing`'s `SizesWithin` type reads it where the permit list names no `maxLimit`. `defineSearch` decides path params from `route.build.length`. `numeric` parses against the spellings `String` writes, and `lastPage` clamps its answer to `[1, MAX_PAGE]`.

**Tech Stack:** TypeScript, nuqs, path-to-regexp, Vitest, nx, pnpm.

**Spec:** `docs/specs/2026-10-03-routing-search-hardening-design.md`

## Global Constraints

- Branch `fix/routing-search-hardening`, worktree `.claude/worktrees/fix+routing-search-hardening`.
- Each commit stays inside one package; `feat(query)` first, then one `fix(routing)` per defect.
- Commit messages from a file via `-F`, paths named on the commit, trailers `Refs: #22` then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` with no blank line between them, subject at most 72 characters.
- `bind-query.ts` takes anything from `@zeroxsolutions/query` with `import type` only; `dist/search/` loads nothing of `query`.
- `MAX_PAGE` is exported from `keys.ts` to `paging.ts` only, never from `src/search/index.ts`.
- No version field is hand-edited; publishing waits for the user.

## Review Focus

1. A `build` written with a default parameter (`(params = fallback) => ...`): its type is static and `build.length` is 0, so both agree; Task 3 pins a parameterless static `build` and a one-parameter dynamic one, and the reviewer checks the default-parameter case by reading `SearchRoute`.
2. An exponent in upper case (`1E5`) or `Infinity` typed into a number key reads as absent, since `String` never writes them; Task 4's absent table carries both.
3. `bindQuery()` called with no type argument: `P` is `unknown`, names no `maxLimit`, and is now held to 100; Task 2's type spec carries the case.
4. A total of exactly `MAX_PAGE * size` answers `MAX_PAGE`, not 1; Task 5 asserts the boundary beside the case past it.
5. The existing literal-`maxLimit` and wide-`maxLimit` cases of `bind-query.types.spec.ts` keep compiling unchanged; Task 2 runs the whole type spec, not only the new lines.

---

### Task 1: `query` exports the cap a permit list defaults to

**Files:**
- Modify: `packages/query/src/query-permits.ts:4-8`
- Modify: `packages/query/src/query-parser.ts:26`
- Modify: `packages/query/src/query-schema.ts:136`

**Interfaces:**
- Produces: `export const DEFAULT_MAX_LIMIT = 100;` from `@zeroxsolutions/query` (re-exported through `export * from './query-permits.js'`), typed as the literal `100`.

The behaviour is already pinned: `query-parser.spec.ts` "still resolves a page window, which needs no permit-list" expects a limit of 500 clamped to `100`, and `query-schema.spec.ts` "publishes the page window as integers within its bounds" expects `maximum: 100`. Those cases keep their literal `100`: asserting against the constant would pass whatever the constant became. This task is a refactor under them, so its RED is in Task 2, which is the first consumer.

Ruling against the spec's Testing row for `query`: no new case is added, because the two cases above already assert the default cap and a new one would repeat them.

- [ ] **Step 1: Run the pinning cases green before the change**

Run: `cd packages/query && pnpm exec vitest run src/query-parser.spec.ts src/query-schema.spec.ts`
Expected: PASS, every case.

- [ ] **Step 2: Declare the constant beside `PaginationBounds`**

In `packages/query/src/query-permits.ts`, after the imports:

```ts
/** The page size a permit list with no `maxLimit` is capped at, by the parser and in the published schema. */
export const DEFAULT_MAX_LIMIT = 100;
```

- [ ] **Step 3: Read it in both fallbacks**

`packages/query/src/query-parser.ts:26`:

```ts
  const { defaultLimit = 20, maxLimit = DEFAULT_MAX_LIMIT } = bounds;
```

with `DEFAULT_MAX_LIMIT` added to its existing import from `./query-permits.js` (add the import if the file takes only types from there: `import { DEFAULT_MAX_LIMIT, type PaginationBounds } from './query-permits.js';`, keeping whatever else it already imports).

`packages/query/src/query-schema.ts:136`:

```ts
  const { defaultLimit = 20, maxLimit = DEFAULT_MAX_LIMIT } = permits;
```

with the same import change.

- [ ] **Step 4: Run the package's tests, typecheck and lint**

Run: `pnpm nx run-many -t lint typecheck test -p @zeroxsolutions/query`
Expected: `Successfully ran targets lint, typecheck, test for project @zeroxsolutions/query`

- [ ] **Step 5: Commit**

Message file:

```
feat(query): export the page size cap a permit list defaults to

Why: routing holds the sizes a route offers to the cap the parser
applies, and a permit list with no maxLimit gets 100 from two
literals no other package could read.

Refs: #22
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

```bash
git commit -F <message file> -- packages/query/src/query-permits.ts packages/query/src/query-parser.ts packages/query/src/query-schema.ts
```

---

### Task 2: offered sizes are held to query's default cap

**Files:**
- Modify: `packages/routing/src/search/bind-query.types.spec.ts`
- Modify: `packages/routing/src/search/bind-query.ts:1-20` (imports), `:110-122` (`SizesWithin`)
- Modify: `packages/routing/package.json` (`peerDependencies['@zeroxsolutions/query']`)

**Interfaces:**
- Consumes: `DEFAULT_MAX_LIMIT` from Task 1, as a type: `import type { DEFAULT_MAX_LIMIT } from '@zeroxsolutions/query'`.
- Produces: no new name; `QueryBinder<P>` refuses a route whose sizes pass 100 where `P` names no `maxLimit`.

- [ ] **Step 1: Write the failing type cases**

In `bind-query.types.spec.ts`, after the `bindQuery<{ readonly maxLimit: 99 }>()(wide, {});` line:

```ts
const twoHundred = defineSearch(
  createStaticRoute('/two-hundred', () => '/two-hundred'),
  { ...paging({ sizes: [50, 200], default: 50 }) },
);
// @ts-expect-error - a size past the parser's default cap, where the permit list names no maxLimit
bindQuery<typeof tripStopQueryPermits>()(twoHundred, {});
// @ts-expect-error - no permit list at all is held to the same default cap
bindQuery()(twoHundred, {});
// A size of 100 fits the default cap.
const defaultCapped = bindQuery<typeof tripStopQueryPermits>()(wide, {});
// An optional wide maxLimit cannot be compared in the type; the runtime option covers it.
const optionalWide = bindQuery<{ readonly maxLimit?: number }>()(twoHundred, {});
```

and extend the runtime case's list: `void [everyMember, stops, thousandQuery, defaultCapped, optionalWide];`

- [ ] **Step 2: Run the typecheck to see it fail**

Run: `pnpm nx typecheck @zeroxsolutions/routing`
Expected: FAIL with `TS2578: Unused '@ts-expect-error' directive.` on the two new `@ts-expect-error` lines, and nothing else.

- [ ] **Step 3: Read the cap from `P`, or the default**

In `bind-query.ts`, add `DEFAULT_MAX_LIMIT` to the existing `import type { ... } from '@zeroxsolutions/query';`. Replace `SizesWithin` and its doc comment with:

```ts
/** The cap a size is held to: `P`'s own `maxLimit`, or the parser's default where `P` names none. */
type LimitOf<P> = 'maxLimit' extends keyof P ? P['maxLimit' & keyof P] : typeof DEFAULT_MAX_LIMIT;

/**
 * `unknown` where every offered size fits the literal cap `LimitOf<P>` names, and a named error where one does not. A
 * route offering no choice of sizes has none to compare, and a wide or optional `maxLimit` cannot be compared; both
 * pass.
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
```

- [ ] **Step 4: Run the typecheck and the package's tests**

Run: `pnpm nx run-many -t typecheck test -p @zeroxsolutions/routing`
Expected: `Successfully ran targets typecheck, test for project @zeroxsolutions/routing` (and its dependency `@zeroxsolutions/query`, if nx lists it).

- [ ] **Step 5: Raise the peer range to the version that exports the constant**

Run: `pnpm nx release version --projects=@zeroxsolutions/query --dry-run 2>&1 | grep -E "New version|new version"`
Expected: one line naming the version `query` will be released at (Task 1's `feat` on `0.7.1`).

Set `packages/routing/package.json` `peerDependencies['@zeroxsolutions/query']` to `^<that version>`. Then:

Run: `pnpm install && git status --short`
Expected: `packages/routing/package.json` modified; if `pnpm-lock.yaml` changed too, it goes in this commit, named.

Run: `pnpm nx lint @zeroxsolutions/routing`
Expected: `Successfully ran target lint for project @zeroxsolutions/routing`.

- [ ] **Step 6: Commit**

```
fix(routing): hold offered sizes to query's default page cap

Why: a permit list with no maxLimit is capped at 100 by the parser,
so a route offering more compiled and the gateway clamped every
larger page while the pager stepped by the size asked for.

Refs: #22
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

```bash
git commit -F <message file> -- packages/routing/src/search/bind-query.ts packages/routing/src/search/bind-query.types.spec.ts packages/routing/package.json
```

(plus `pnpm-lock.yaml` if Step 5 showed it changed).

---

### Task 3: a route's path params are decided by its `build`

**Files:**
- Modify: `packages/routing/src/search/read.spec.ts`
- Modify: `packages/routing/src/search/build.spec.ts`
- Modify: `packages/routing/src/search/define-search.ts:1` (imports), `:107-113` (`hasParams`), `:115-135` (doc comment), `:138-141` (`dynamic`)

**Interfaces:**
- Produces: no new name; `defineSearch` behaviour only.

- [ ] **Step 1: Write the failing cases in `read.spec.ts`**

Add `createDynamicRoute` to the `../lib/create-route.js` import and `text` to the `./keys.js` import. Inside `describe('read', ...)`, at the end:

```ts
  it('reads a static route whose pattern names a param, as its type says', () => {
    const pinned = defineSearch(createStaticRoute('/trips/:tripId', () => '/trips/trip_1'), { q: text({ max: 20 }) });

    expect(pinned.read('?q=hoi')).toEqual({ state: { q: 'hoi' }, canonicalHref: '/trips/trip_1?q=hoi', repeated: false });
  });

  it('reads a dynamic route whose pattern names no param, as its type says', () => {
    const byQuery = defineSearch(
      createDynamicRoute<{ tripId: string }>('/trips', ({ tripId }) => `/trips?trip=${tripId}`),
      { q: text({ max: 20 }) },
    );

    expect(byQuery.read(tripId, '?q=hoi').state).toEqual({ q: 'hoi' });
  });
```

- [ ] **Step 2: Write the failing cases in `build.spec.ts`**

Add the imports `import { createDynamicRoute, createStaticRoute } from '../lib/create-route.js';`, `import { defineSearch } from './define-search.js';` and `import { text } from './keys.js';`. At the end of the file:

```ts
describe('build on a route whose pattern and build disagree', () => {
  it('builds a static route whose pattern names a param from its state', () => {
    const pinned = defineSearch(createStaticRoute('/trips/:tripId', () => '/trips/trip_1'), { q: text({ max: 20 }) });

    expect(pinned.build({ q: 'hoi' })).toBe('/trips/trip_1?q=hoi');
  });

  it('builds a dynamic route whose pattern names no param from its params and state', () => {
    const byQuery = defineSearch(
      createDynamicRoute<{ tripId: string }>('/trips', ({ tripId }) => `/trips?trip=${tripId}`),
      { q: text({ max: 20 }) },
    );
    const [path, query] = byQuery.build({ tripId: 'trip_1' }, { q: 'hoi' }).split('?');

    expect(path).toBe('/trips');
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({ trip: 'trip_1', q: 'hoi' });
  });
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `cd packages/routing && pnpm exec vitest run src/search/read.spec.ts src/search/build.spec.ts`
Expected: FAIL on the four new cases: the static ones with `TypeError: Cannot convert undefined or null to object` (read) and `'/trips/trip_1'` received for build; the dynamic ones with a `TypeError` destructuring `tripId` of `undefined`.

- [ ] **Step 4: Decide from `build.length`**

In `define-search.ts`: delete the `import { parse, type Token } from 'path-to-regexp';` line and the whole `hasParams` function. Replace the two lines

```ts
  // A dynamic route's functions take its path params first; whether it has any is in its pattern.
  const dynamic = hasParams(parse(route.pathname).tokens);
```

with

```ts
  // A dynamic route's functions take its path params first. It has them where its `build` declares a parameter,
  // the question `SearchRoute` asks of the type; the pattern can say otherwise.
  const dynamic = route.build.length > 0;
```

In the doc comment of `defineSearch`, after its first paragraph, add:

```ts
 * A route takes path params where its `build` declares a parameter. A `build` that takes them through a rest
 * parameter (`(...args) => ...`) declares none at runtime, so such a wrapper is not a route this takes.
 *
```

- [ ] **Step 5: Run the package's tests, typecheck and lint**

Run: `pnpm nx run-many -t lint typecheck test -p @zeroxsolutions/routing`
Expected: `Successfully ran targets lint, typecheck, test for project @zeroxsolutions/routing`. If `@nx/dependency-checks` now reports `path-to-regexp` obsolete, it is not: `src/lib/create-route.ts` still imports `match` from it.

- [ ] **Step 6: Commit**

```
fix(routing): decide a route's path params from its build

Why: defineSearch read the pattern while its type read build, so a
static route with a param pattern threw on read and a dynamic route
with none threw on build.

Refs: #22
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

```bash
git commit -F <message file> -- packages/routing/src/search/define-search.ts packages/routing/src/search/read.spec.ts packages/routing/src/search/build.spec.ts
```

---

### Task 4: `numeric` reads only the spellings it writes

**Files:**
- Modify: `packages/routing/src/search/read.spec.ts`
- Modify: `packages/routing/src/search/keys.ts:310-330` (`numeric`)

**Interfaces:**
- Produces: no new name; `numeric`'s parser only.

- [ ] **Step 1: Write the failing cases**

Add `numeric` to the `./keys.js` import of `read.spec.ts`. After the `describe('read', ...)` block:

```ts
describe('a number key', () => {
  const priced = defineSearch(createStaticRoute('/priced', () => '/priced'), {
    price: numeric({ min: -1e30, max: 1e30 }),
  });
  const priceOf = (value: string): number | null => priced.read(`?price=${encodeURIComponent(value)}`).state.price;

  it.each(['5', '-5', '2.5', '1e-7', '1e+21'])('reads %p, a spelling String writes', (value) => {
    expect(priceOf(value)).toBe(Number(value));
  });

  it.each(['0x10', '0b1', '1e3', '1E5', '+5', '.5', '5.', ' 5', '5 ', 'Infinity'])(
    'reads %p, a spelling String never writes, as absent',
    (value) => {
      expect(priceOf(value)).toBeNull();
    },
  );

  it('reads back a value it writes in exponent form', () => {
    const { state } = priced.read('?price=1e%2B21');

    expect(priced.read(priced.build(state).split('?')[1] ?? '').state).toEqual(state);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd packages/routing && pnpm exec vitest run src/search/read.spec.ts`
Expected: FAIL on `'0x10'` (received 16), `'0b1'` (1), `'1e3'` (1000), `'1E5'` (100000), `'+5'` (5), `'.5'` (0.5), `'5.'` (5), `' 5'` and `'5 '` (5); `'Infinity'` and every "reads" case already pass.

- [ ] **Step 3: Parse against the spellings `String` writes**

In `keys.ts`, above `numeric`:

```ts
/** The spellings `String` writes for a finite number, the only ones a number key reads. */
const DECIMAL = /^-?\d+(\.\d+)?(e[+-]\d+)?$/u;
```

and replace the body of `numeric`'s `parse` with:

```ts
      parse: (value) => {
        if (!DECIMAL.test(value)) return null;
        const read = Number(value);
        // `1e+400` is spelled like a number and reads as Infinity.
        if (!Number.isFinite(read) || (options.integer === true && !Number.isInteger(read))) return null;
        return Math.min(options.max, Math.max(options.min, read));
      },
```

- [ ] **Step 4: Run the package's tests, typecheck and lint**

Run: `pnpm nx run-many -t lint typecheck test -p @zeroxsolutions/routing`
Expected: `Successfully ran targets lint, typecheck, test for project @zeroxsolutions/routing`, the round-trip spec's `price=10` and `price=12` cases included.

- [ ] **Step 5: Commit**

```
fix(routing): read only the number spellings a number key writes

Why: Number read 0x10 as 16 and 1e3 as 1000, so a link nobody's
screen wrote opened on a value instead of reading as absent.

Refs: #22
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

```bash
git commit -F <message file> -- packages/routing/src/search/keys.ts packages/routing/src/search/read.spec.ts
```

---

### Task 5: `lastPage` answers a page a link reads

**Files:**
- Modify: `packages/routing/src/search/paging.spec.ts`
- Modify: `packages/routing/src/search/keys.ts:57-61` (`MAX_PAGE`)
- Modify: `packages/routing/src/search/paging.ts`

**Interfaces:**
- Produces: `export const MAX_PAGE = 1_000_000;` from `keys.ts`, imported by `paging.ts` only.

- [ ] **Step 1: Write the failing cases**

In `paging.spec.ts`, inside `describe('lastPage', ...)`:

```ts
  it('answers 1 for a total that is not a finite number', () => {
    const state = places.read('').state;

    expect(places.lastPage(state, Number.NaN)).toBe(1);
    expect(places.lastPage(state, Number.POSITIVE_INFINITY)).toBe(1);
    expect(places.lastPage(state, Number.NEGATIVE_INFINITY)).toBe(1);
  });

  it('answers no page past the highest one a link reads back', () => {
    const state = places.read('?size=10').state;
    const last = places.lastPage(state, 10 * 1_000_000 + 1);

    expect(places.lastPage(state, 10 * 1_000_000)).toBe(1_000_000);
    expect(last).toBe(1_000_000);
    expect(places.read(places.build(state, { page: last }).split('?')[1] ?? '').state.page).toBe(last);
  });
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd packages/routing && pnpm exec vitest run src/search/paging.spec.ts`
Expected: FAIL: `NaN` received for `Number.NaN`, `Infinity` for `POSITIVE_INFINITY`, `1000001` for the total past the cap. `NEGATIVE_INFINITY` and the exact boundary already pass.

- [ ] **Step 3: Export `MAX_PAGE` and clamp**

In `keys.ts`, change `const MAX_PAGE = 1_000_000;` to `export const MAX_PAGE = 1_000_000;` (its doc comment stays).

`paging.ts` becomes:

```ts
import type { SearchCodec, Values } from './codec.js';
import { MAX_PAGE } from './keys.js';

/**
 * The last page `total` rows fill at the state's size: 1 for a total that is not a finite number, and never past
 * `MAX_PAGE`, since a link to a page past it reads back as page 1.
 */
export function lastPage(codec: SearchCodec, state: Values, total: number): number {
  if (!Number.isFinite(total)) return 1;
  const page = codec.pageName === undefined ? undefined : codec.keyOf(codec.pageName).paging;
  const fixed = page?.part === 'page' ? page.fixedSize : null;
  const size = codec.sizeName === undefined ? (fixed ?? 1) : (state[codec.sizeName] as number);
  return Math.min(MAX_PAGE, Math.max(1, Math.ceil(total / size)));
}
```

- [ ] **Step 4: Run the package's tests, typecheck and lint**

Run: `pnpm nx run-many -t lint typecheck test -p @zeroxsolutions/routing`
Expected: `Successfully ran targets lint, typecheck, test for project @zeroxsolutions/routing`; `index.spec.ts` still lists no `MAX_PAGE` among the subpath's exports.

- [ ] **Step 5: Commit**

```
fix(routing): answer a page a link reads back from lastPage

Why: a total that was not a finite number answered NaN, and a total
past a million pages answered a page the page key reads as page 1.

Refs: #22
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

```bash
git commit -F <message file> -- packages/routing/src/search/keys.ts packages/routing/src/search/paging.ts packages/routing/src/search/paging.spec.ts
```

---

### After the tasks

- Clear the typecheck incremental state, then run the whole gate cold: `find packages -name '*.tsbuildinfo' -not -path '*/node_modules/*' -delete && pnpm nx run-many -t lint typecheck build test --skip-nx-cache > <workspace>/gate.log 2>&1; tail -5 <workspace>/gate.log`, expecting `Successfully ran targets lint, typecheck, build, test for <N> projects` with `<N>` the workspace's project count.
- `grep -c "@zeroxsolutions/query" packages/routing/dist/search/*.js` answers 0 for every file.
- Final whole-branch review, then push and PR only on the user's word.
