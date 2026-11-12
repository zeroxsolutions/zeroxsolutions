# @zeroxsolutions/db

A shared database library providing base entities, repository patterns, and query utilities built on top of [Drizzle ORM](https://orm.drizzle.team/). Supports both **PostgreSQL**, on any drizzle Postgres driver (`postgres-js`, `node-postgres`, ...), and **Cloudflare D1** (SQLite).

## Features

- Base table schema with common audit columns (`id`, `createdAt`, `updatedAt`, `deletedAt`)
- Abstract `BaseRepository` split as a Spring Data repository is: public methods that take no condition, and
  protected ones taking a `where` that only a finder the repository names can call
- `BaseViewRepository` for PostgreSQL materialized views, reading with the options a table repository takes
- Reads that name what they load: a `read` of columns and nested relations, a `filter` tree, an `orderBy` with the
  primary key appended, and a page window only when one is given
- `READS` (`defineReads`), declared once per context: each table's order as a relation, its `virtual` filter and
  order names, and where a sort puts NULL rows; `relationsOf` for the relationships a permit list names; `withoutRelation` for a relation a finder
  loads through one of its own
- The filter vocabulary the wire toolkit is generic over: `filterOperatorSchema` / `FilterOperator` (15 operators),
  `filterValueSchema`, and typed refusals (`UnknownQueryField`, `UnknownReadName`)
- Transaction support for all operations
- Automatic soft-delete filtering at every level of a read (excludes `deletedAt IS NOT NULL` by default)
- `DrizzleUnitOfWork` + transactional `outboxTable` / `DrizzleOutbox` - the `@zeroxsolutions/cosmic` `IUnitOfWork` port implementation (atomic use case + domain events staged in the same transaction)

## Installation

Published to the public npm registry. Pin the version once in the consuming repo's
`pnpm-workspace.yaml` catalog and reference `catalog:` from every package that needs it - two
projects resolving two versions of one toolkit is the failure that avoids.

```sh
pnpm add @zeroxsolutions/db drizzle-orm zod
```

## Package Exports

Import from the subpath that matches your driver. **There is no root entry**: `package.json` still
declares `"."`, but no `src/index.ts` exists for the build to emit it from, so
`from '@zeroxsolutions/db'` does not resolve.

| Export path                     | Description                                                                                                                                  |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `@zeroxsolutions/db/postgres`   | PostgreSQL entity, repository, view repository, unit of work, outbox, and types                                                              |
| `@zeroxsolutions/db/d1`         | Cloudflare D1 (SQLite) entity, repository, unit of work, outbox, and types                                                                   |
| `@zeroxsolutions/db/utils`      | `defineReads`, `relationsOf`, `withoutRelation`, the read and order types, the filter-value schema + operator enum, the refusals, omit masks |
| `@zeroxsolutions/db/testing`    | A throwaway Postgres container carrying your schema, on the engine you name, the container timeout, a fake uuid v7, and a wait on a lock     |
| `@zeroxsolutions/db/containers` | A start that retries testcontainers' port-bind timeout, and the forced remove that tears down a container you started yourself               |

---

## PostgreSQL

### Base Entity

Take `idColumn` for the primary key and spread `timestamps` beside it:

```ts
import { pgTable } from 'drizzle-orm/pg-core';
import { idColumn, timestamps, timestampIndexes } from '@zeroxsolutions/db/postgres';

export const users = pgTable(
  'users',
  {
    id: idColumn.$type<UserId>(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    ...timestamps,
  },
  (table) => timestampIndexes(table, 'users'),
);
```

- `idColumn` - `uuid`, primary key, app-assigned **uuid v7** (via `$defaultFn`, time-ordered for index locality).
  It is declared per table rather than spread, so `$type` can tag it with the id that table mints; a table
  keyed by a natural or composite key simply does not take it.
- `timestamps` adds `createdAt` (defaults to now), `updatedAt` (auto-updated on change) and `deletedAt`
  (nullable, used for soft deletes). All three are `timestamptz`, so what is stored is an instant
  rather than a wall-clock reading; the TypeScript type is `Date` either way, which is why the
  column type is the only thing carrying that guarantee.

`timestampIndexes` creates indexes on `createdAt`, `updatedAt`, and `deletedAt`.

### BaseRepository

Extend `BaseRepository`; a read or a write keyed by anything but the id is a finder you name, over a protected method:

```ts
import { eq } from 'drizzle-orm';
import { BaseRepository, type Database, type FindAllOptions } from '@zeroxsolutions/db/postgres';
import * as schema from './schema';
import { READS, usersTable } from './schema';

export class UserRepository extends BaseRepository<typeof usersTable, typeof schema, 'usersTable'> {
  constructor(db: Database<typeof schema>) {
    super(db, usersTable, 'usersTable', READS); // the export name, and the context's READS
  }

  findAllAndCountByTenantId(tenantId: string, options?: FindAllOptions<typeof schema, 'usersTable'>) {
    return this.findAllAndCountWhere(eq(usersTable.tenantId, tenantId), options);
  }
}
```

The third argument is the table's EXPORT name in the schema, which drizzle's relational query looks a relation up
by; omitted, a read that loads a relation throws.

#### Public methods

No public method takes a condition, so no SQL reaches the repository from outside it.

| Method                             | Description                                                  |
| ---------------------------------- | ------------------------------------------------------------ |
| `findOneById(id, options?)`        | The row with that id, or `null`                              |
| `findAllById(ids, options?)`       | Every row with one of those ids; no page window              |
| `existsById(id, options?)`         | Whether a row holds the id                                   |
| `findAll(options?)`                | The rows the options match                                   |
| `findAllAndCount(options?)`        | Those rows, and the count under the same filter, in parallel |
| `count(options?)`                  | How many rows the filter matches                             |
| `create(data, options?)`           | Insert one row, returns it                                   |
| `createMany(data[], options?)`     | Bulk insert, returns the rows                                |
| `updateById(id, data, options?)`   | Update by id                                                 |
| `deleteById(id, options?)`         | Hard delete by id                                            |
| `deleteAllById(ids, options?)`     | Hard delete every id                                         |
| `softDeleteById(id, options?)`     | Set `deletedAt` by id                                        |
| `softDeleteAllById(ids, options?)` | Set `deletedAt` on every id                                  |

On a multi-tenant table every one of them crosses tenants; a tenant-scoped repository exposes named finders instead.

#### Protected methods

`findOneWhere`, `findAllWhere`, `findAllAndCountWhere`, `countWhere`, `existsWhere`, `updateWhere`, `deleteWhere`,
`softDeleteWhere` and `nullifyBy`, each taking a drizzle `where` beside the options. A finder's name states that
condition (`findAllAndCountByTenantId`), the way a Spring Data derived query's does.

An aggregate the base has no method for, such as one grouped count, takes `matchConditionOf(where, options)`: the
condition a count under those options runs, its filter, `virtual` names and soft-delete condition included, so the
aggregate matches the rows a page read under the same options does. It is protected, so a hand-written query stays
inside a repository.

#### Read options

```ts
type FindOneOptions = {
  read?: Read; // what loads; every column and no relation where absent
  softDeleted?: boolean; // whether marked root rows match (default: false)
  at?: Date; // the instant a virtual name is decided at (default: the call)
  context?: unknown; // the request's own values a virtual name is decided against, handed through unchecked
};
type FindAllOptions = FindOneOptions & {
  filter?: FilterNode[]; // the condition tree; root nodes join by `and`
  orderBy?: { field: string; direction: 'asc' | 'desc' }[]; // the primary key is appended
  limit?: number; // with none, every match
  offset?: number;
};
type CountOptions = { filter?: FilterNode[]; softDeleted?: boolean; at?: Date; context?: unknown };
```

A read holds no transaction: one that must see a write in progress belongs to an aggregate repository on the unit of
work's executor. The writes still take `tx`.

| `read` holds                   | The finder loads                                                            |
| ------------------------------ | --------------------------------------------------------------------------- |
| nothing                        | every column of the root table, and no relation                             |
| `columns`                      | those columns; on the root table its primary key beside them                |
| `relations.<name>`             | that relation under its own nested `read`, every column where it names none |
| `relations.<name>.orderBy`     | the related rows in that order, in place of the one `READS` declares        |
| `relations.<name>.softDeleted` | that relation's marked rows too                                             |

The soft-delete condition holds at every level: a marked related row of a relation to one loads as `null`, and the
marked rows of a relation to many are left out. A name the table does not hold throws `UnknownReadName`, naming its
path. A read loading no relation takes a plain `select`, so a repository given no `queryKey` still narrows its row.

`findAll` and `findAllAndCount` order by `orderBy` followed by each primary key column it does not already name,
ascending, on both Postgres and D1. Rows that tie have no order of their own, so without the key two pages could be cut
from two orders of the same rows, repeating one row and skipping another.

A filter or an order name resolves to a `virtual` name of the context's `READS` first, then to a relation to one row,
compared by the related row's id (`equals` and `in` only), then to a column; anything else throws `UnknownQueryField`
before any SQL is built.

#### READS

```ts
import { defineReads } from '@zeroxsolutions/db/utils';

type PlaceReadContext = { origin: { lat: number; lng: number } };

export const READS = defineReads<typeof schema, PlaceReadContext>(schema, {
  openingHoursTable: { orderBy: [{ field: 'weekday', direction: 'asc' }] },
  placesTable: {
    virtual: {
      'openState.status': {
        filter: (condition, { at }) => sql`(<an expression over ${placesTable.id} and ${at}>) = ${condition.value}`,
        order: ({ at }) => sql`<an expression over ${placesTable.id} and ${at}>`,
      },
      distance: {
        order: ({ context }) => sql`<the distance from ${context?.origin.lat}, ${context?.origin.lng} to the place>`,
        nulls: 'last',
      },
    },
    nulls: { featuredAt: 'last' },
  },
});

// a route hands the request's values beside the guarded query
places.findAllAndCount({ ...findOptionsOf(query, permits), context: { origin } });
```

Each key is a table's export name and each order field one of its columns, checked when `defineReads` runs. A
`virtual` filter expression is wrapped in parentheses, so its `or` cannot reach the soft-delete condition.

A `virtual` name receives `at` and the finder's `context`, typed by `defineReads`'s second type argument. The finder
does not check `context`, and hands `undefined` where the caller passed none, so a name reading it decides what it
means without one. A count reads `context` as the page does, so a total and its page match the same rows.

`nulls` puts the rows whose value is NULL `first` or `last` in both directions, rendered as `asc nulls last` or
`desc nulls last`; where it is absent the database decides, which on Postgres is last on `asc` and first on `desc`.
A column's placement sits in the table's `nulls`, keyed by its own columns alone, so a misspelled name fails to compile
and throws when `defineReads` runs. A `virtual` name declares its own beside its `order`.

#### Nullify FK

`nullifyBy` sets a foreign key column to `null` where it matches a given value, from inside a named method:

```ts
// Set categoryId = null on all transactions where categoryId = '123'
detachCategory(categoryId: string, tx: Transaction) {
  return this.nullifyBy('categoryId', categoryId, { tx });
}
```

#### Transactions

Every write accepts an optional `tx` in its options:

```ts
await db.transaction(async (tx) => {
  const user = await userRepo.create({ name: 'Alice', email: 'alice@example.com' }, { tx });
  await profileRepo.create({ userId: user.id }, { tx });
});
```

### BaseViewRepository (Materialized Views)

```ts
import { BaseViewRepository, type Database } from '@zeroxsolutions/db/postgres';
import { userSummaryView } from './views';

// The same schema-typed client the service's table repositories take.
export class UserSummaryViewRepository extends BaseViewRepository<typeof userSummaryView, typeof schema> {
  constructor(db: Database<typeof schema>) {
    super(db, userSummaryView, ['tenantId']); // the columns of the view's unique index
  }
}

// Refresh the materialized view
await repo.refresh({ concurrently: true });
```

A view repository reads with the options a table repository takes, without relations, `softDeleted` or `at`:
`FindAllViewOptions` holds a `read` of `columns`, `filter`, `orderBy`, `limit` and `offset`, `FindOneViewOptions` the
`read`, and `CountViewOptions` the `filter`. Its public `findAll`, `findAllAndCount` and `count` take no condition, and
the protected `findAllWhere`, `findOneWhere`, `findAllAndCountWhere` and `countWhere` do. The constructor's third
argument, the columns of the view's unique index, is appended to every order: a materialized view is read back with no
order of its own, and PostgreSQL documents that different `LIMIT` and `OFFSET` values give inconsistent results
without an `ORDER BY` that fixes one.

### Unit of Work & Transactional Outbox

The write-side implementation of the [`@zeroxsolutions/cosmic`](../cosmic) `IUnitOfWork` port.
`DrizzleUnitOfWork` runs a use case inside one `db.transaction`, handing the work whatever
`makeRepositories` binds to that transaction - the port is generic in that, so it can be a
transaction-scoped DI container the handler resolves its one repository from, rather than an object
carrying every repository the context owns; `DrizzleOutbox` stages an aggregate's
domain events into the `outboxTable` **in that same transaction**, so the aggregate rows and the event
rows commit atomically. A relay (`*-queue`/cron worker) later publishes unsent rows and marks them sent.

```ts
import { DrizzleUnitOfWork, DrizzleOutbox } from '@zeroxsolutions/db/postgres';

// built in the transport per invocation (the db client comes from the connection string)
const uow = new DrizzleUnitOfWork(db, (tx) => {
  const scope = container.createChildContainer(); // bind the transaction to a scoped container
  scope.register(TOKENS.TX, { useValue: tx });
  scope.register(TOKENS.OUTBOX, { useValue: new DrizzleOutbox(tx) });
  return scope;
});

// a handler: aggregate write + staged events commit in ONE transaction
await uow.run(async (tx) => {
  await tx.resolve<IClassAggregateRepository>(TOKENS.CLASS_AGGREGATE_REPOSITORY).save(klass);
  await tx.resolve<IOutboxWriter>(TOKENS.OUTBOX).stage(klass.pullEvents()); // rolls back with the write
});
```

`outboxTable` columns: `id` (uuid v7), `type` (event discriminator), `payload` (`jsonb`), `occurredAt`,
and `publishedAt` (NULL until the relay sends it). The relay reads unsent rows with
`outbox.pullUnpublished(limit)` and acknowledges them with `outbox.markPublished(ids, publishedAt)`.

Two indexes hold the unsent rows alone, so the published ones never slow a relay down:
`idx_outbox_unpublished_occurred_at` on `occurredAt`, for a relay that sends every type, and
`idx_outbox_unpublished_type_occurred_at` on `(type, occurredAt)`, for one that sends only some. Both
answer in `occurredAt` order without a sort.

#### Saving at a version

A root loaded and then saved can race another write of the same row. `updateAtVersion` and `deleteAtVersion`
take the transaction the unit of work hands the handler, the root's table (`id` and `version` columns) and the
id and the version the root was loaded at. The write matches only a row still at that version, moves the
version on, and throws `StaleRootWrite` when no row matched, which rolls the transaction back with the staged
events. Under `REPEATABLE READ` or `SERIALIZABLE` the same race fails the statement with SQLSTATE `40001`
instead. The conflict readers take the error the unit of work threw, wrapped or not:

- `isStaleRootWrite(error, table)` - a `StaleRootWrite` for `table`.
- `isSerializationFailure(error)` - SQLSTATE `40001`; run the unit of work again.
- `isUniqueViolation(error, table, column)` - SQLSTATE `23505` on a unique index, unique constraint or key of
  `table` that covers `column`.

```ts
import {
  isSerializationFailure,
  isStaleRootWrite,
  isUniqueViolation,
  updateAtVersion,
} from '@zeroxsolutions/db/postgres';

// in the aggregate repository's save, bound to the unit of work's transaction
await updateAtVersion(tx, articlesTable, { id, version: loaded.version, set: { title } });

// in the handler that ran the unit of work
try {
  await uow.run(work);
} catch (error) {
  if (isStaleRootWrite(error, articlesTable) || isSerializationFailure(error)) throw new Conflict();
  if (isUniqueViolation(error, articlesTable, articlesTable.slug)) throw new SlugTaken();
  throw error;
}
```

`isUniqueViolation` matches the constraint name the error carries to the unique constraints, unique indexes and
keys the table definition declares, so an index created outside the definition is not recognised. An unnamed
unique index is matched under the name drizzle-kit gives it, and an unnamed one with an expression member is not
recognised; name it.

---

## Cloudflare D1 (SQLite)

The D1 adapter mirrors the PostgreSQL API but targets Cloudflare D1.

### Base Entity

```ts
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { idColumn, timestamps, timestampIndexes } from '@zeroxsolutions/db/d1';

export const users = sqliteTable(
  'users',
  {
    id: idColumn.$type<UserId>(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    ...timestamps,
  },
  (table) => timestampIndexes(table, 'users'),
);
```

Dates are stored as ISO 8601 strings (`text` columns) and auto-managed.

### BaseRepository (D1)

```ts
import { BaseRepository } from '@zeroxsolutions/db/d1';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { users } from './schema';
import type * as schema from './schema';

export class UserRepository extends BaseRepository<typeof users, typeof schema, 'users'> {
  constructor(db: DrizzleD1Database<typeof schema>) {
    super(db, users, 'users');
  }
}
```

The D1 `BaseRepository` exposes the same methods as the PostgreSQL version.

### Unit of Work & Transactional Outbox (D1)

The D1 write-side implementation of the [`@zeroxsolutions/cosmic`](../cosmic) `IUnitOfWork` port.
Unlike the Postgres variant - which runs `work` inside one interactive `db.transaction` closure
with a consistent read snapshot - **D1 has no interactive transactions**, so `DrizzleD1UnitOfWork`
is a **batch-collect** write unit. During `run(work)`, an enlisted write pushes its prepared
statement into a per-run collector; on `work` resolution the collected statements flush as ONE
atomic D1 `batch()` (all succeed or all roll back). If `work` throws, nothing flushes.

**Enlisting is opt-in.** The D1 `BaseRepository` in this package executes every mutator immediately,
so it does NOT join the batch. Only `DrizzleOutbox` (constructed with the collector) and repositories
a consuming context writes against the collector do. A repository that must commit with the batch
pushes its statement instead of awaiting it, which is what the `{ db, collector }` context below is for.

```ts
import { DrizzleD1UnitOfWork, DrizzleOutbox } from '@zeroxsolutions/db/d1';

// built in the transport per invocation (the db client comes from the Hyperdrive/D1 binding)
const uow = new DrizzleD1UnitOfWork(db, ({ db, collector }) => {
  const scope = container.createChildContainer(); // reads use db; writes push to collector
  scope.register(TOKENS.TX, { useValue: { db, collector } });
  scope.register(TOKENS.OUTBOX, { useValue: new DrizzleOutbox(db, collector) });
  return scope;
});

// a handler: aggregate write + staged events flush as ONE batch() (atomic)
await uow.run(async (tx) => {
  await tx.resolve<ILinkAggregateRepository>(TOKENS.LINK_AGGREGATE_REPOSITORY).save(link);
  await tx.resolve<IOutboxWriter>(TOKENS.OUTBOX).stage(link.pullEvents());
}); // -> flush [save, ...stage] as ONE batch()
```

A consuming context's D1 aggregate repository takes both the `db` (for immediate `load` reads) and
the per-run `collector` (for writes). Reads inside `work` execute immediately against current data
and are NOT isolated (no transaction snapshot). The load-then-write race is closed by saving at a version, below.

`DrizzleD1UnitOfWork.run` hands `makeRepositories` a `{ db, collector }` context. The collector is
an array-backed sink (`{ push(statement) }`) the UoW owns per run; do not capture it across runs.
The D1 `DrizzleOutbox` mirrors the Postgres surface (`stage` / `pullUnpublished(limit)` /
`markPublished(ids, publishedAt)`); `stage` pushes into the caller's collector when one is provided
(so it commits with the aggregate write), or executes immediately when constructed standalone (relay
use). `outboxTable` columns: `id` (uuid v7), `type` (event discriminator), `payload` (text - SQLite
has no `jsonb`, so the relay `JSON.parse`s), `occurredAt`, and `publishedAt` (NULL until the relay
sends it), with the same two indexes over the unsent rows as the Postgres table.

#### Saving at a version

`versionedRootUpdate(db, table, { id, version, set })` and `versionedRootDelete(db, table, { id, version })`
return the two statements that save an existing root: the write, only where the row still holds `version`
(an update moves the version on), and a guard that makes the batch fail when that write changed no row. Put them
first in the batch, so the child writes after them roll back with a refused root. The root's `id` must be a text
column; an `INTEGER PRIMARY KEY` is refused by the type, because the guard's NULL would become a fresh rowid.
The readers take the error the batch threw, wrapped or not:

- `isStaleRootWrite(error, table)` - the guard refused a stale root of `table`.
- `isUniqueViolation(error, table, column)` - a unique index or key refused a value in `column`.
- `toStoredInstant(date)` - the stored text form of a timestamp column (ISO-8601 UTC with milliseconds and `Z`), which
  SQLite orders as instants only while every value has it; write every declared timestamp through it.

```ts
import { isStaleRootWrite, isUniqueViolation, versionedRootUpdate } from '@zeroxsolutions/db/d1';

// in the aggregate repository's save, on the unit of work's collector
collector.push(...versionedRootUpdate(db, linksTable, { id, version: loaded.version, set: { title } }));

// in the handler that ran the unit of work
try {
  await uow.run(work);
} catch (error) {
  if (isStaleRootWrite(error, linksTable)) throw new Conflict();
  if (isUniqueViolation(error, linksTable, linksTable.slug)) throw new SlugTaken();
  throw error;
}
```

The guard is proven on SQLite through the D1 fake, not on D1 itself.

> **Limitation.** D1's `batch()` is atomic but non-interactive, so the D1 UoW gives all-or-nothing
> write atomicity without a transaction-scoped read snapshot. A handler that loads, decides, then
> writes is subject to lost-update unless its save goes through `versionedRootUpdate` or `versionedRootDelete`.

---

## Utilities

Import from `@zeroxsolutions/db/utils`. The builders that turn a filter and an order into SQL are the base
repository's own; a finder hands `filter` and `orderBy` to it unchanged.

#### Supported Operators

All 15, as `filterOperatorSchema` declares them:

| Operator                               | Description                                                                                                     |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `equals` / `notEquals`                 | Exact match / not equal                                                                                         |
| `in` / `notIn`                         | Array membership; an empty array contributes no condition                                                       |
| `contains` / `startsWith` / `endsWith` | Case-insensitive text match: `ILIKE` on Postgres, `LIKE` on SQLite, which is already case-insensitive for ASCII |
| `gt` / `gte` / `lt` / `lte`            | Numeric/date comparisons                                                                                        |
| `between`                              | Range (`from` / `to`, both optional)                                                                            |
| `notBetween`                           | Range exclusion (`from` and `to`, both required)                                                                |
| `isNull` / `isNotNull`                 | Null checks; carry no `value` key at all                                                                        |

A `%` or `_` in a text value is escaped, so it matches literally rather than as a wildcard.

### relationsOf

`relationsOf(schema, '<table export>')` answers the relations the schema declares on that table, each with the type
its fieldset is keyed by (its table's SQL name), its primary key, and its own relations, read when a path walks into
them. A permit list carries it as `relationships`, `permitsFor` checks a relationship filter's name against it, and
`findOptionsOf` in `@zeroxsolutions/jsonapi` finds an included relation's fieldset through it. It throws on a key that
is no table export (a table's SQL name is not one).

### withoutRelation

`withoutRelation(options, path)` answers the options with the relation at `path` taken out of their read, and every
relation the read named under it; the options are unchanged where the read names no such relation. A relation load has
no condition of its own, so a finder that may answer only some of a relation's rows, such as the caller's own, takes
the relation out and loads it through a finder that carries the condition:

```ts
findOneVisibleById(id: PostId, memberId: MemberId, options?: FindOneOptions<typeof schema, 'postsTable'>) {
  // ['review', 'appeals'] leaves the review and takes its appeals out
  return this.findOne(eq(postsTable.id, id), withoutRelation(options, ['reviews']));
}
```

### Reading the query off a request

This package ships **no** query schema and knows no wire format. Parse the request with
[`@zeroxsolutions/query`](../query), and turn the guarded query into finder options with `findOptionsOf` from
[`@zeroxsolutions/jsonapi`](../jsonapi):

```ts
import { collectionQuerySchema } from '@zeroxsolutions/query';
import { findOptionsOf } from '@zeroxsolutions/jsonapi';

createRoute({ request: { query: collectionQuerySchema(usersQueryPermits) } });
const [rows, total] = await usersRepository.findAllAndCountByTenantId(
  tenantId,
  findOptionsOf(c.req.valid('query'), usersQueryPermits),
);
```

Pass `filterItem: filterValueSchema` in the permits so the parsed clauses are the ones this package's finders accept.

### Omit Constants

Three column masks, each a plain `{ column: true }` object to hand to a schema builder's `omit` or to
`Omit<...>`. This package exports the masks only - it ships no `omit` helper of its own.

| Mask                  | Drops                                   |
| --------------------- | --------------------------------------- |
| `defaultSelectOmit`   | `deletedAt`                             |
| `defaultResponseOmit` | the above plus `createdAt`, `updatedAt` |
| `defaultInsertOmit`   | the above plus `id`                     |

```ts
import { defaultInsertOmit } from '@zeroxsolutions/db/utils';

type InsertUser = Omit<typeof users.$inferInsert, keyof typeof defaultInsertOmit>;
```

---

## Testing Seam

`@zeroxsolutions/db/testing` starts a throwaway Postgres in Docker with your own schema already
created in it, so a repository test runs against the engine it deploys to rather than against a mock.

Everything it imports is an **optional** peer dependency, so a service that never imports this
subpath installs none of it. A package whose tests do want it declares all three:

```sh
pnpm add -D @testcontainers/postgresql drizzle-kit pg @types/pg
```

```ts
import {
  CONTAINER_TIMEOUT_MS,
  type DisposablePostgres,
  fakeUuidV7,
  startDisposablePostgres,
} from '@zeroxsolutions/db/testing';
import * as schema from './lib/db/index.js';

// The engine THIS package deploys, written down once here. It is asked for rather than defaulted:
// only you know which major your deployment runs, and a container started on another one passes.
const POSTGRES_IMAGE = 'postgres:17-alpine';

let database: DisposablePostgres<typeof schema>;

beforeAll(async () => {
  database = await startDisposablePostgres(schema, POSTGRES_IMAGE);
}, CONTAINER_TIMEOUT_MS);

afterAll(async () => {
  await database?.stop();
});
```

A suite that cannot use the client - a worker e2e reaching its database through a Hyperdrive
binding - takes `database.connectionString` and hands that to its test pool instead.

This package names no engine for you, and exports no constant standing in as that argument. Which
major you run is your deployment's own fact, so `image` takes no default: a forgotten argument is a
typecheck failure rather than a suite that quietly passed on a major you do not deploy.

| Export                                   | What it is                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `startDisposablePostgres(schema, image)` | Starts the container, creates `schema` in it, and returns a node-postgres Drizzle client typed against it (a raw `execute` answers a `QueryResult`, rows under `.rows`), the `connectionString` it dialled, and the `stop()` that tears it down. A server `WARNING` prints as one line on `console.warn`; lower severities are dropped |
| `CONTAINER_TIMEOUT_MS`                   | 180s, for the hook that starts a container: an image pull on a cold machine outruns vitest's 5s default                                                                                                                                                                                                                                |
| `fakeUuidV7`                             | Random bits in a v7 layout: it passes a v7 check, and is not time-ordered like a minted id                                                                                                                                                                                                                                             |

### Waiting until one backend blocks another

A spec proving that a second transaction waits on a lock the first one holds runs each on its own
backend with `runOnBackend`, then waits for that pair with `waitUntilBlockedBy`:

```ts
import { runOnBackend, waitUntilBlockedBy } from '@zeroxsolutions/db/testing';

const holder = runOnBackend(database.db, async (tx) => {
  await tx.select().from(notes).where(eq(notes.id, id)).for('update');
  await released;
});
await holder.pid;
const waiter = runOnBackend(database.db, (tx) => tx.select().from(notes).where(eq(notes.id, id)).for('update'));

await waitUntilBlockedBy(database.db, waiter, holder);
```

Counting the sessions `pg_stat_activity` lists as waiting on a lock does not do this job: every spec
file sharing the server adds its own waiters to the count, so a wait for one passes before your
session blocks, and a wait for an exact number never passes.

| Export                                             | What it is                                                                                                                                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `runOnBackend(db, work)`                           | Opens a transaction, reads its backend's pid, then runs `work` in it. Returns `{ pid, result }`: the pid once the transaction has started, and `work`'s own result                                                       |
| `waitUntilBlockedBy(db, waiter, holder, options?)` | Resolves once `holder` is among the backends `waiter` waits on. Each is a `runOnBackend` handle or a bare pid. Rejects when `waiter`'s result settles first, and after `timeoutMs` (5000; polled every `intervalMs`, 20) |

### A container you started yourself

A global setup that starts its own container, to migrate a template or several databases, tears it down
with `removeContainer` from `@zeroxsolutions/db/containers`, not with the container's `stop()`:

```ts
import { removeContainer, startContainer } from '@zeroxsolutions/db/containers';

const container = await startContainer(new PostgreSqlContainer(image));
// ...
return () => removeContainer(container);
```

`stop()` sends a stop and then a separate remove, and on a loaded host the daemon answers that remove
with 409 "container is running", failing a suite whose every case passed. `removeContainer` is one forced
remove, volumes included, and it is what `startDisposablePostgres`'s `stop()` calls. It rejects for a
container the daemon no longer knows, so a teardown that runs twice shows. This subpath imports nothing
but `@testcontainers/postgresql`, so an e2e project that installs no `drizzle-kit` can use it.

`startContainer(builder, { attempts })` starts it through the builder you pass. testcontainers waits a
fixed 10 seconds for the daemon to report the ports bound, and `withStartupTimeout` does not reach that
wait, so a loaded CI host fails with "Timed out after 10000ms while waiting for container ports to be
bound to the host". `startContainer` removes the half-started container and starts again, 3 times in all
unless `attempts` says otherwise, and rethrows any other error at once. It labels each attempt's
container to find it again, so a builder set to `withReuse()` never reuses one.

---

## Building

```bash
pnpm nx build @zeroxsolutions/db
```

## Testing

```bash
pnpm nx test @zeroxsolutions/db
```
