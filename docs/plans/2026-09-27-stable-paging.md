# Stable paging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `findAll` in `@zeroxsolutions/db` orders every page by the caller's sort followed by the table's
primary key, a disposable Postgres stops printing server notices as raw objects, and travel takes the
release and closes travel#278, travel#279 and travel#281.

**Architecture:** A private helper `totalOrder(table, sort)` appends the primary key columns the sort
does not name; both `findAll` branches of the Postgres and the D1 `BaseRepository` pass its result to the
unchanged `buildOrderBy`. `startDisposablePostgres` hands postgres.js an `onnotice` that prints a
`WARNING` as one line and drops the rest. travel raises its catalog entry for `@zeroxsolutions/db` and
pins the reported defect with a test at the consumer.

**Tech Stack:** TypeScript, drizzle-orm 0.45 (`pg-core`, `sqlite-core`), postgres.js 3.4.9, Vitest 4
(globals on in `packages/db`), testcontainers, `node:sqlite`, nx, pnpm.

**Spec:** `docs/specs/2026-09-27-stable-paging-design.md` (this repository).

## Global Constraints

- Work only in the worktrees: zeroxsolutions `.claude/worktrees/db-stable-paging` (branch
  `fix/db-stable-paging`), travel `.claude/worktrees/catalogue-stable-paging` (branch
  `fix/catalogue-stable-paging`). Never commit in either main checkout.
- Every `fix(db)` commit touches files under `packages/db/` only. A release-triggering commit that also
  touches a file outside every project makes every package resolve a patch.
- `buildOrderBy` keeps its meaning: it translates the clauses it is given and adds nothing.
- `totalOrder` is not re-exported from `packages/db/src/utils/index.ts`; the published surface does not
  change.
- Appended key columns sort `asc`; a key column the sort already names is not appended again.
- `startDisposablePostgres(schema, image)` keeps its signature.
- Never hand-edit a `version` field. The released number is read off the release run.
- All authored text is plain ASCII.
- Run tasks through nx targets (`pnpm nx run <project>:<target>`), never the tool directly.

## Review Focus

1. A table whose primary key is declared with `primaryKey({ columns })` in a different order from its
   columns: the appended order is the key's, not the table's. Pinned in Task 1.
2. A key column whose property key differs from its SQL name (`placeId` over `place_id`): it is
   appended under the property key, or `buildOrderBy` throws `UnknownQueryField`. Pinned in Task 1.
3. A read that goes through `include` (the relational `findMany` branch) rather than the plain select:
   it takes the same tie-break. Pinned in Tasks 2 and 3.
4. A read with no sort at all, the case the four travel repositories fall back from: it orders by the
   key rather than by nothing. Pinned in Tasks 2 and 3.
5. A caller that sorts by the key itself in `desc`: its direction survives and the key is not
   appended a second time. Pinned in Task 1.

---

## zeroxsolutions

All commands in this part run from
`/Users/tus/ZeroXSolutions/zeroxsolutions/.claude/worktrees/db-stable-paging`.

### Task 1: `totalOrder`

**Files:**
- Create: `packages/db/src/utils/total-order.ts`
- Test: `packages/db/src/utils/total-order.spec.ts`

**Interfaces:**
- Consumes: `SortField` from `@zeroxsolutions/query` (`{ field: string; direction: 'asc' | 'desc' }`).
- Produces: `totalOrder(table: PgTable<PgTableConfig> | SQLiteTable<SQLiteTableConfig>, sort: SortField[] | undefined): SortField[]`,
  imported by Tasks 2 and 3 as `import { totalOrder } from '../../utils/total-order.js';`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/db/src/utils/total-order.spec.ts
import { integer as pgInteger, pgTable, primaryKey as pgPrimaryKey, text as pgText } from 'drizzle-orm/pg-core';
import {
  integer as sqliteInteger,
  primaryKey as sqlitePrimaryKey,
  sqliteTable,
  text as sqliteText,
} from 'drizzle-orm/sqlite-core';
import { totalOrder } from './total-order.js';

const pgPlaces = pgTable('places', { id: pgText('id').primaryKey(), name: pgText('name') });

// The key lists `day` first while the table lists `tripId` first, so an order read off the table's
// columns and one read off the key disagree.
const pgStops = pgTable(
  'stops',
  { tripId: pgText('trip_id').notNull(), day: pgInteger('day').notNull(), createdAt: pgText('created_at') },
  (table) => [pgPrimaryKey({ columns: [table.day, table.tripId] })],
);

const pgPlaceNotes = pgTable('place_notes', { placeId: pgText('place_id').primaryKey(), body: pgText('body') });

const pgLog = pgTable('log', { body: pgText('body') });

const sqlitePlaces = sqliteTable('places', { id: sqliteText('id').primaryKey(), name: sqliteText('name') });

const sqliteStops = sqliteTable(
  'stops',
  {
    tripId: sqliteText('trip_id').notNull(),
    day: sqliteInteger('day').notNull(),
    createdAt: sqliteText('created_at'),
  },
  (table) => [sqlitePrimaryKey({ columns: [table.day, table.tripId] })],
);

describe('totalOrder', () => {
  it('orders a read given no sort by the primary key alone', () => {
    expect(totalOrder(pgPlaces, undefined)).toEqual([{ field: 'id', direction: 'asc' }]);
    expect(totalOrder(pgPlaces, [])).toEqual([{ field: 'id', direction: 'asc' }]);
  });

  it('breaks a tie on a non-unique column with the primary key, after the caller order', () => {
    expect(totalOrder(pgPlaces, [{ field: 'name', direction: 'desc' }])).toEqual([
      { field: 'name', direction: 'desc' },
      { field: 'id', direction: 'asc' },
    ]);
  });

  it('keeps a key column the sort already names in its own place and direction', () => {
    expect(
      totalOrder(pgPlaces, [
        { field: 'id', direction: 'desc' },
        { field: 'name', direction: 'asc' },
      ]),
    ).toEqual([
      { field: 'id', direction: 'desc' },
      { field: 'name', direction: 'asc' },
    ]);
  });

  it('appends every column of a composite key, in the order the key declares them', () => {
    expect(totalOrder(pgStops, [{ field: 'createdAt', direction: 'desc' }])).toEqual([
      { field: 'createdAt', direction: 'desc' },
      { field: 'day', direction: 'asc' },
      { field: 'tripId', direction: 'asc' },
    ]);
  });

  it('appends only the key columns the sort does not name', () => {
    expect(totalOrder(pgStops, [{ field: 'tripId', direction: 'desc' }])).toEqual([
      { field: 'tripId', direction: 'desc' },
      { field: 'day', direction: 'asc' },
    ]);
  });

  it('names a key column by its property key, which is what buildOrderBy resolves', () => {
    expect(totalOrder(pgPlaceNotes, [{ field: 'body', direction: 'asc' }])).toEqual([
      { field: 'body', direction: 'asc' },
      { field: 'placeId', direction: 'asc' },
    ]);
  });

  it('leaves the sort as it is on a table with no primary key', () => {
    expect(totalOrder(pgLog, [{ field: 'body', direction: 'asc' }])).toEqual([{ field: 'body', direction: 'asc' }]);
    expect(totalOrder(pgLog, undefined)).toEqual([]);
  });

  it('reads the key off a SQLite table the same way', () => {
    expect(totalOrder(sqlitePlaces, [{ field: 'name', direction: 'asc' }])).toEqual([
      { field: 'name', direction: 'asc' },
      { field: 'id', direction: 'asc' },
    ]);
    expect(totalOrder(sqliteStops, undefined)).toEqual([
      { field: 'day', direction: 'asc' },
      { field: 'tripId', direction: 'asc' },
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm nx run @zeroxsolutions/db:test -- src/utils/total-order.spec.ts`
Expected: FAIL, the suite cannot resolve `./total-order.js`.

- [ ] **Step 3: Write the implementation**

```ts
// packages/db/src/utils/total-order.ts
import type { SortField } from '@zeroxsolutions/query';
import { getTableColumns, is, type Column } from 'drizzle-orm';
import { getTableConfig as getPgTableConfig, PgTable, type TableConfig as PgTableConfig } from 'drizzle-orm/pg-core';
import {
  getTableConfig as getSQLiteTableConfig,
  type SQLiteTable,
  type TableConfig as SQLiteTableConfig,
} from 'drizzle-orm/sqlite-core';

type OrderableTable = PgTable<PgTableConfig> | SQLiteTable<SQLiteTableConfig>;

/**
 * The caller's sort followed by each primary key column it does not already name, ascending, so no
 * two rows tie and every page of a walk is cut from the same order.
 *
 * Kept apart from `buildOrderBy`, which a consumer applies one clause at a time to build its own
 * order: a key appended to each clause would land in the middle of that order. Kept out of
 * `utils/index.ts` too, which re-exports everything it names.
 */
export function totalOrder(table: OrderableTable, sort: SortField[] | undefined): SortField[] {
  const requested = sort ?? [];
  const named = new Set(requested.map((item) => item.field));
  const appended = primaryKeyFields(table)
    .filter((field) => !named.has(field))
    .map((field): SortField => ({ field, direction: 'asc' }));
  return [...requested, ...appended];
}

/**
 * The property keys of the table's primary key columns, in the order the key declares them.
 *
 * A property key and not the SQL name, because a `SortField` names a column the way
 * `getTableColumns` keys it. A composite key sets no column's `primary` flag, so it is read off the
 * table config instead.
 */
function primaryKeyFields(table: OrderableTable): string[] {
  const columns: Record<string, Column> = getTableColumns(table);
  const fieldOf = new Map(Object.entries(columns).map(([field, column]) => [column, field]));
  const declared = Object.values(columns).filter((column) => column.primary);
  const composite = (is(table, PgTable) ? getPgTableConfig(table) : getSQLiteTableConfig(table)).primaryKeys[0]?.columns;
  const keyColumns: Column[] = declared.length > 0 ? declared : (composite ?? []);
  return keyColumns.flatMap((column) => fieldOf.get(column) ?? []);
}
```

If `is(table, PgTable)` does not narrow the else branch to `SQLiteTable` under `typecheck`, narrow it
with `is(table, SQLiteTable)` imported as a value from `drizzle-orm/sqlite-core` instead of casting.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm nx run @zeroxsolutions/db:test -- src/utils/total-order.spec.ts`
Expected: PASS, 8 tests.

Run: `pnpm nx run-many -t lint,typecheck --projects=@zeroxsolutions/db`
Expected: both succeed with no warning.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/utils/total-order.ts packages/db/src/utils/total-order.spec.ts
git commit -F - <<'EOF'
fix(db): derive a total order from a sort and the table's primary key

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
```

### Task 2: the Postgres `findAll` takes the total order

**Files:**
- Modify: `packages/db/src/base/postgres/repository.ts` (imports at line 22; `findAll` at lines 188-233)
- Test: `packages/db/src/base/postgres/repository.spec.ts`

**Interfaces:**
- Consumes: `totalOrder` from Task 1.
- Produces: nothing new; `findAll`/`findAllAndCount` keep their signatures.

- [ ] **Step 1: Write the failing tests**

In `repository.spec.ts`, beside the `rows` table declaration (line 10):

```ts
// Three rows that tie on `rank`, inserted in reverse key order, so the table's own order and the key
// order differ and a read that orders by `rank` alone answers the first.
const tiedRows = pgTable('tied_rows', { id: text('id').primaryKey(), rank: integer('rank') });
```

Beside `class RowRepository` (line 29):

```ts
class TiedRowRepository extends BaseRepository<typeof tiedRows> {}
```

Beside `let repository: RowRepository;` (line 35):

```ts
let tied: TiedRowRepository;
```

Add `eq` to the `drizzle-orm` import at line 2: `import { eq, relations } from 'drizzle-orm';`.

In `beforeAll`, after the two `insert into books` lines and before `create materialized view`:

```ts
  await client.unsafe('create table tied_rows (id text primary key, rank integer)');
  await client.unsafe("insert into tied_rows values ('c', 1), ('b', 1), ('a', 1)");
  // Two books that tie on title, inserted in reverse key order, for the relational branch.
  await client.unsafe("insert into books values ('b4', null, 'Tied'), ('b3', null, 'Tied')");
```

and after `bookTitles = ...`:

```ts
  tied = new TiedRowRepository(drizzle(client), tiedRows);
```

Then a new `describe` after `the page window the repository actually serves`:

```ts
/** Every row a read answers, fetched one row per statement, the way a client walks pages. */
async function walk<R>(read: (offset: number) => Promise<R[]>, rows: number): Promise<R[]> {
  const walked: R[] = [];
  for (let offset = 0; offset < rows; offset++) walked.push(...(await read(offset)));
  return walked;
}

describe('rows that tie on the sort hold one order across every page', () => {
  it('breaks the tie with the primary key, so a walk repeats no row and skips none', async () => {
    const walked = await walk(
      (offset) => tied.findAll(undefined, { limit: 1, offset, sort: [{ field: 'rank', direction: 'asc' }] }),
      3,
    );
    expect(walked.map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('orders a read given no sort by the primary key rather than by nothing', async () => {
    const walked = await walk((offset) => tied.findAll(undefined, { limit: 1, offset }), 3);
    expect(walked.map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('breaks the tie on the relational branch an include takes too', async () => {
    const walked = await walk(
      (offset) =>
        books.findAll(eq(bookTable.title, 'Tied'), {
          include: ['author'],
          limit: 1,
          offset,
          sort: [{ field: 'title', direction: 'asc' }],
        }),
      2,
    );
    expect(walked.map((book) => book.id)).toEqual(['b3', 'b4']);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm nx run @zeroxsolutions/db:test -- src/base/postgres/repository.spec.ts`
Expected: the new "orders a read given no sort" case FAILS with `['c', 'b', 'a']`. The other two new
cases are expected to fail the same way (insertion order); if either of them PASSES here, the engine
happened to answer key order and that case does not discriminate: stop and report it rather than
proceeding. Every existing case still passes (the two new books have no author and sort after `b1`, `b2`).

- [ ] **Step 3: Write the implementation**

In `repository.ts`, below the `utils/index.js` import at line 22:

```ts
import { totalOrder } from '../../utils/total-order.js';
```

In `findAll`, compute the order once, directly after `const read = resolveRelationalRead(...)`:

```ts
    // The key after the caller's sort: rows that tie on it have no order of their own, and two pages
    // cut from two orders of the same rows repeat one and skip another.
    const orderClauses = buildOrderBy(this.table, totalOrder(this.table, options?.sort));
```

Replace `orderBy: buildOrderBy(this.table, options?.sort),` in the `findMany` call with
`orderBy: orderClauses,`, and delete the later line
`const orderClauses = buildOrderBy(this.table, options?.sort);` so the select's
`.orderBy(...orderClauses)` reads the one computed above.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm nx run @zeroxsolutions/db:test -- src/base/postgres/repository.spec.ts`
Expected: PASS, every case including the three new ones.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/base/postgres/repository.ts packages/db/src/base/postgres/repository.spec.ts
git commit -F - <<'EOF'
fix(db): break a sort tie with the primary key on every Postgres page

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
```

### Task 3: the D1 `findAll` takes the total order

**Files:**
- Modify: `packages/db/src/base/d1/repository.ts` (imports at line 19; `findAll` at lines 188-233)
- Test: `packages/db/src/base/d1/repository.spec.ts`

**Interfaces:**
- Consumes: `totalOrder` from Task 1.
- Produces: nothing new.

- [ ] **Step 1: Write the failing tests**

In `repository.spec.ts`, change the imports at lines 1 and 3:

```ts
import { eq, relations } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
```

Beside the `bookTable` declaration:

```ts
// Three rows that tie on `rank`, inserted in reverse key order, so the table's own order and the key
// order differ and a read that orders by `rank` alone answers the first.
const tiedRows = sqliteTable('tied_rows', { id: text('id').primaryKey(), rank: integer('rank') });
```

Beside `class AuthorRepository`:

```ts
class TiedRowRepository extends BaseRepository<typeof tiedRows> {}
```

Beside `let authors: AuthorRepository;`:

```ts
let tied: TiedRowRepository;
```

Append to the `underlying.exec` script, after the two `INSERT INTO books` lines:

```sql
    CREATE TABLE tied_rows (id TEXT PRIMARY KEY, rank INTEGER);
    INSERT INTO tied_rows VALUES ('c', 1), ('b', 1), ('a', 1);
    INSERT INTO books VALUES ('b4', NULL, 'Tied'), ('b3', NULL, 'Tied');
```

After `authors = ...`:

```ts
  tied = new TiedRowRepository(drizzle(d1), tiedRows);
```

Then a new `describe` at the end of the file:

```ts
/** Every row a read answers, fetched one row per statement, the way a client walks pages. */
async function walk<R>(read: (offset: number) => Promise<R[]>, rows: number): Promise<R[]> {
  const walked: R[] = [];
  for (let offset = 0; offset < rows; offset++) walked.push(...(await read(offset)));
  return walked;
}

describe('rows that tie on the sort hold one order across every D1 page', () => {
  it('breaks the tie with the primary key, so a walk repeats no row and skips none', async () => {
    const walked = await walk(
      (offset) => tied.findAll(undefined, { limit: 1, offset, sort: [{ field: 'rank', direction: 'asc' }] }),
      3,
    );
    expect(walked.map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('orders a read given no sort by the primary key rather than by nothing', async () => {
    const walked = await walk((offset) => tied.findAll(undefined, { limit: 1, offset }), 3);
    expect(walked.map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('breaks the tie on the relational branch an include takes too', async () => {
    const walked = await walk(
      (offset) =>
        books.findAll(eq(bookTable.title, 'Tied'), {
          include: ['author'],
          limit: 1,
          offset,
          sort: [{ field: 'title', direction: 'asc' }],
        }),
      2,
    );
    expect(walked.map((book) => book.id)).toEqual(['b3', 'b4']);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm nx run @zeroxsolutions/db:test -- src/base/d1/repository.spec.ts`
Expected: the three new cases FAIL with insertion order (`['c', 'b', 'a']`, `['b4', 'b3']`). If any of
them PASSES here, stop and report it: that case does not discriminate. The existing seven still pass.

- [ ] **Step 3: Write the implementation**

In `repository.ts`, below the `utils/index.js` import at line 19:

```ts
import { totalOrder } from '../../utils/total-order.js';
```

In `findAll`, directly after `const read = resolveRelationalRead(...)`:

```ts
    // The key after the caller's sort: rows that tie on it have no order of their own, and two pages
    // cut from two orders of the same rows repeat one and skip another.
    const orderClauses = buildOrderBy(this.table, totalOrder(this.table, options?.sort));
```

Replace `orderBy: buildOrderBy(this.table, options?.sort),` in the `findMany` call with
`orderBy: orderClauses,`, and `.orderBy(...buildOrderBy(this.table, options?.sort));` on the select with
`.orderBy(...orderClauses);`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm nx run @zeroxsolutions/db:test -- src/base/d1/repository.spec.ts`
Expected: PASS, ten cases.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/base/d1/repository.ts packages/db/src/base/d1/repository.spec.ts
git commit -F - <<'EOF'
fix(db): break a sort tie with the primary key on every D1 page

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
```

### Task 4: a disposable Postgres prints a WARNING as one line and drops the rest

**Files:**
- Modify: `packages/db/src/testing/disposable-postgres.ts:34`
- Test: `packages/db/src/testing/disposable-postgres.spec.ts`

**Interfaces:**
- Consumes: `postgres.Notice` from `postgres` (`{ [field: string]: string }`; postgres.js fills
  `severity`, `code` and `message`).
- Produces: nothing new; `startDisposablePostgres(schema, image)` is unchanged.

- [ ] **Step 1: Write the failing tests**

In `disposable-postgres.spec.ts`, change the first import to `import { eq, sql } from 'drizzle-orm';`
and append:

```ts
describe('the notices the server raises', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('drops a NOTICE, which a search for a stop word alone raises twice per statement', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await database.db.execute(sql`do $$ begin raise notice 'text-search query contains only stop words'; end $$`);

    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('prints a WARNING as one line naming its code and message', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await database.db.execute(sql`do $$ begin raise warning 'disk nearly full'; end $$`);

    expect(warn.mock.calls).toEqual([['postgres 01000: disk nearly full']]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm nx run @zeroxsolutions/db:test -- src/testing/disposable-postgres.spec.ts`
Expected: FAIL. The NOTICE case reports `log` called once with the raw notice object (postgres.js
defaults `onnotice` to `console.log`); the WARNING case reports `warn` never called.

- [ ] **Step 3: Write the implementation**

In `disposable-postgres.ts`, replace `const client = postgres(connectionString);` with:

```ts
  const client = postgres(connectionString, { onnotice: reportNotice });
```

and add below `startDisposablePostgres`:

```ts
/**
 * Prints a server WARNING as one line and drops every lower severity. Left to its default, postgres.js
 * prints each notice as a raw object, and a full-text search for a stop word alone raises two per
 * statement, so a suite's real failure scrolls past between them.
 */
function reportNotice(notice: postgres.Notice): void {
  if (notice['severity'] === 'WARNING') console.warn(`postgres ${notice['code']}: ${notice['message']}`);
}
```

Use dot access (`notice.severity`) instead of brackets if the package's lint config does not require
bracket access for index signatures; `lint` in Step 4 decides.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm nx run @zeroxsolutions/db:test -- src/testing/disposable-postgres.spec.ts`
Expected: PASS, seven cases.

Run: `pnpm nx run-many -t lint,typecheck --projects=@zeroxsolutions/db`
Expected: both succeed with no warning.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/testing/disposable-postgres.ts packages/db/src/testing/disposable-postgres.spec.ts
git commit -F - <<'EOF'
fix(db): print a disposable Postgres's warnings as one line and drop its notices

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
```

### Task 5: the README says what `findAll` and the seam now do

**Files:**
- Modify: `packages/db/README.md` (FindAll Options at line 127, Order Builder at lines 358-368, Testing
  Seam table at lines 486-490)

- [ ] **Step 1: Edit the FindAll Options block**

Replace line 127:

```ts
  sort?: SortField[];    // [{ field: 'createdAt', direction: 'desc' }]
```

with:

```ts
  sort?: SortField[];    // [{ field: 'createdAt', direction: 'desc' }]; the primary key is appended
```

and add below the closing fence of that block, before the paragraph starting "`fields` and `include`":

```md
`findAll` and `findAllAndCount` order by `sort` followed by each primary key column it does not
already name, ascending, on both Postgres and D1. Rows that tie on `sort` have no order of their own,
so without the key two pages could be cut from two orders of the same rows, repeating one row and
skipping another. With no `sort`, a page is ordered by the key alone.
```

- [ ] **Step 2: Edit the Order Builder entry**

Add below the Order Builder code block:

```md
`buildOrderBy` translates exactly the clauses it is given and appends no key, so it can build part of
an order one clause at a time. A read that pages over its result owes itself a unique last clause.
```

- [ ] **Step 3: Edit the Testing Seam table**

Replace the `startDisposablePostgres(schema, image)` row with:

```md
| `startDisposablePostgres(schema, image)` | Starts the container, creates `schema` in it, and returns a Drizzle client typed against it, the `connectionString` it dialled, and the `stop()` that tears it down. A server `WARNING` prints as one line on `console.warn`; lower severities are dropped |
```

- [ ] **Step 4: Check the text**

Run: `grep -nP '[^\x00-\x7F]' packages/db/README.md`
Expected: no line added by this task is listed.

- [ ] **Step 5: Commit**

```bash
git add packages/db/README.md
git commit -F - <<'EOF'
docs(db): say findAll appends the primary key and which notices the seam prints

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
```

### Task 6: the zeroxsolutions PR

- [ ] **Step 1: Run the whole gate**

Run: `pnpm nx run-many -t lint,typecheck,build,test --projects=@zeroxsolutions/db`
Expected: all succeed, no lint warning.

- [ ] **Step 2: Push and open the PR**

```bash
git push -u origin fix/db-stable-paging
gh pr create --base master --title "fix(db): hold one order across every page, and quiet the disposable Postgres" --body-file <body file>
```

The body names the spec, travel#278 and travel#279 as the defects fixed (they close from the travel
PR), and ends with the attribution line from the session's system reminder.

---

## Release

Not a task an implementer runs: a publish reaches the registry and cannot be taken back, so it waits
for the owner's go-ahead after the PR merges. From a clean `master` in a fresh zeroxsolutions worktree:

```sh
git clean -xdfq packages/db/dist
pnpm nx release version --projects=@zeroxsolutions/db --git-tag=false
pnpm nx release changelog <version> --projects=@zeroxsolutions/db
pnpm nx release publish --projects=@zeroxsolutions/db
git push origin master && git push origin '@zeroxsolutions/db@<version>'
```

`<version>` is read off the version step's output: the `fix(db)` commits make it a patch over `9.0.0`.
Read the versioning half for any dependent it fanned out to, and publish those too.

---

## travel

All commands in this part run from
`/Users/tus/ZeroXSolutions/travel/.claude/worktrees/catalogue-stable-paging`, after the release above
is on the registry. Run `pnpm install --frozen-lockfile` once first.

### Task 7: travel pins travel#278 and takes the release

**Files:**
- Test: `packages/catalogue/src/lib/repositories/place-repository.spec.ts`
- Modify: `pnpm-workspace.yaml:29`, `pnpm-lock.yaml`
- Modify: `packages/catalogue/src/lib/repositories/place-repository.ts:77-78`

**Interfaces:**
- Consumes: `@zeroxsolutions/db` at the released `<version>`; `guardedQuery`, `CONFIRMED_AT`,
  `DRAFT_ID`, `PUBLISHED_ID`, `placeIdSchema`, `PlaceId`, `placesTable` already in the spec.

- [ ] **Step 1: Write the failing test**

In `place-repository.spec.ts`, below `PUBLISHED_ID` (line 41):

```ts
const FIRST_TWIN_ID = placeIdSchema.parse('0199a1f4-0000-7000-8000-000000000004');
const SECOND_TWIN_ID = placeIdSchema.parse('0199a1f4-0000-7000-8000-000000000005');
```

Below `insertAlpha`:

```ts
/** A published place named `Twin`, so two of them tie on the default order. */
function twin(id: PlaceId): typeof placesTable.$inferInsert {
  return {
    id,
    name: 'Twin',
    addressLine: 't',
    province: 'Ha Noi',
    description: 'd',
    knownFor: 'k',
    typicalVisitMinutes: 45,
    timezone: 'Asia/Ho_Chi_Minh',
    status: 'published',
    source: 'staff',
    confirmedAt: CONFIRMED_AT,
  };
}
```

Rename the case at line 285 from
`'orders a page it was given no sort for, which is what stops two pages repeating a row'` to
`'orders a page it was given no sort for by name'`, and add directly after it:

```ts
  it('holds two places sharing a name in one order, so a walk repeats neither and skips neither', async () => {
    // Inserted in reverse id order, so the table's own order and the id order differ: a read ordered
    // by name alone answers them in insertion order, and is free to answer either.
    await postgres.db.insert(placesTable).values([twin(SECOND_TWIN_ID), twin(FIRST_TWIN_ID)]);

    const walked: PlaceId[] = [];
    for (let offset = 0; offset < 4; offset++) {
      const [rows] = await repository.findAllAndCountByQuery(guardedQuery({ offset, limit: 1 }));
      walked.push(...rows.map((row) => row.id));
    }

    expect(walked).toEqual([DRAFT_ID, PUBLISHED_ID, FIRST_TWIN_ID, SECOND_TWIN_ID]);
  });
```

- [ ] **Step 2: Run the test to verify it fails on 9.0.0**

Run: `pnpm nx run @zeroxsolutions/catalogue:test -- src/lib/repositories/place-repository.spec.ts`
Expected: the new case FAILS with the twins in insertion order (`SECOND_TWIN_ID` before
`FIRST_TWIN_ID`). If it passes, stop and report: it does not discriminate.

- [ ] **Step 3: Take the release**

In `pnpm-workspace.yaml`, change `"@zeroxsolutions/db": "9.0.0"` to `"@zeroxsolutions/db": "<version>"`.

Run: `pnpm install`
Expected: `pnpm-lock.yaml` changes only the `@zeroxsolutions/db` entries.

- [ ] **Step 4: Correct the comment on `BY_NAME`**

Replace lines 77-78 of `place-repository.ts`:

```ts
/** The order a page of places is listed in where the query asks for none: two pages of an unordered read repeat rows. */
```

with:

```ts
/** The order a page of places is listed in where the query asks for none. */
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm nx run @zeroxsolutions/catalogue:test -- src/lib/repositories/place-repository.spec.ts`
Expected: PASS, including the new case, and no raw notice objects in the output of the search cases
(travel#279).

- [ ] **Step 6: Commit**

```bash
git add pnpm-workspace.yaml pnpm-lock.yaml packages/catalogue/src/lib/repositories/place-repository.ts packages/catalogue/src/lib/repositories/place-repository.spec.ts
git commit -F - <<'EOF'
fix(catalogue): hold places sharing a name in one order across pages

Takes @zeroxsolutions/db <version>, whose findAll appends the primary key to every sort and whose
disposable Postgres no longer prints server notices as raw objects.

Closes #278
Closes #279

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
```

### Task 8: travel#281, the non-null assertion in the aggregate spec

**Files:**
- Modify: `packages/catalogue/src/lib/repositories/place-aggregate-repository.spec.ts:447-456`

- [ ] **Step 1: See the warning**

Run: `pnpm nx run @zeroxsolutions/catalogue:lint`
Expected: success with one warning, `Forbidden non-null assertion`, at
`place-aggregate-repository.spec.ts:456`.

- [ ] **Step 2: Narrow the load the way the rest of the spec does**

Replace:

```ts
    const stored = await repository.load({ id: ID });
    stored?.edit({
```

with:

```ts
    const stored = await repository.load({ id: ID });
    if (!stored) throw new Error('the place saved above must load');
    stored.edit({
```

and `await repository.save(stored!);` with `await repository.save(stored);`.

- [ ] **Step 3: Run lint and the spec**

Run: `pnpm nx run @zeroxsolutions/catalogue:lint`
Expected: success with no warning.

Run: `pnpm nx run @zeroxsolutions/catalogue:test -- src/lib/repositories/place-aggregate-repository.spec.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add packages/catalogue/src/lib/repositories/place-aggregate-repository.spec.ts
git commit -F - <<'EOF'
test(catalogue): narrow the loaded place instead of asserting it non-null

Closes #281

Co-Authored-By: Claude Opus 5.5 (1M context) <noreply@anthropic.com>
EOF
```

### Task 9: the travel PR and the board

- [ ] **Step 1: Run the gate**

Run: `pnpm nx run-many -t lint,typecheck,test --projects=@zeroxsolutions/catalogue,@zeroxsolutions/notification,@zeroxsolutions/safety`
Expected: all succeed with no warning. The notification and safety suites run because their
repositories take the new order through the upgrade.

- [ ] **Step 2: Push, open the PR, move the board**

```bash
git push -u origin fix/catalogue-stable-paging
gh pr create --base master --title "fix(catalogue): hold one order across every page" --body-file <body file>
```

Move travel#278, travel#279 and travel#281 to In review on project 13 (`gh project item-edit`, option
`df73e18b`).
