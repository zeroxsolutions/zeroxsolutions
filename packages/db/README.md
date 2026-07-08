# @zeroxsolutions/db

A shared database library providing base entities, repository patterns, and query utilities built on top of [Drizzle ORM](https://orm.drizzle.team/). Supports both **PostgreSQL** (via `postgres-js`) and **Cloudflare D1** (SQLite).

## Features

- Base table schema with common audit columns (`id`, `createdAt`, `updatedAt`, `deletedAt`)
- Abstract `BaseRepository` with full CRUD, soft-delete, pagination, and relation support
- `BaseViewRepository` for PostgreSQL materialized views
- Type-safe filter and ordering utilities with Zod validation, plus a `QueryableFields` whitelist guard (`assertQueryableFields`)
- Transaction support for all operations
- Automatic soft-delete filtering (excludes `deletedAt IS NOT NULL` by default)
- `DrizzleUnitOfWork` + transactional `outboxTable` / `DrizzleOutbox` — the `@zeroxsolutions/cosmic` `IUnitOfWork` port implementation (atomic use case + domain events staged in the same transaction)

## Installation

This is a private internal package. Add it as a workspace dependency:

```json
{
  "dependencies": {
    "@zeroxsolutions/db": "*"
  }
}
```

## Package Exports

| Export path              | Description                                |
| ------------------------ | ------------------------------------------ |
| `@zeroxsolutions/db`     | Re-exports everything (utils)              |
| `@zeroxsolutions/db/postgres` | PostgreSQL entity, repository, unit of work, outbox, and types |
| `@zeroxsolutions/db/d1`  | Cloudflare D1 (SQLite) entity, repository, and types |
| `@zeroxsolutions/db/utils` | Filter builders, order builders, the field-whitelist guard, schemas, constants |

---

## PostgreSQL

### Base Entity

Import `baseTable` and `defaultIndexedBaseColumns` to compose your table schemas:

```ts
import { pgTable } from 'drizzle-orm/pg-core';
import { baseTable, defaultIndexedBaseColumns } from '@zeroxsolutions/db/postgres';

export const users = pgTable(
  'users',
  {
    ...baseTable,
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
  },
  (table) => defaultIndexedBaseColumns(table, 'users'),
);
```

`baseTable` adds:
- `id` — `uuid`, primary key, app-assigned **uuid v7** (via `$defaultFn` — time-ordered for index locality)
- `createdAt` — `timestamp`, defaults to now
- `updatedAt` — `timestamp`, auto-updated on change
- `deletedAt` — `timestamp`, nullable (used for soft deletes)

`defaultIndexedBaseColumns` creates indexes on `createdAt`, `updatedAt`, and `deletedAt`.

### BaseRepository

Extend `BaseRepository` to get a fully featured data access layer:

```ts
import { eq } from 'drizzle-orm';
import { BaseRepository } from '@zeroxsolutions/db/postgres';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { users } from './schema';
import type * as schema from './schema';

export class UserRepository extends BaseRepository<typeof users, typeof schema, 'users'> {
  constructor(db: PostgresJsDatabase<typeof schema>) {
    super(db, users, 'users'); // 'users' is the queryKey for relational queries
  }

  findOneByEmail(email: string) {
    return this.findOne(eq(users.email, email));
  }
}
```

#### Available Methods

| Method | Description |
| ------ | ----------- |
| `findAll(where, options?)` | Paginated list query |
| `findAllAndCount(where, options?)` | Paginated list + total count in parallel |
| `findOne(where, options?)` | First matching record or `null` |
| `findOneById(id, options?)` | Find by primary key or `null` |
| `create(data, options?)` | Insert one record, returns inserted row |
| `createMany(data[], options?)` | Bulk insert, returns inserted rows |
| `update(where, data, options?)` | Update matching records, returns first updated row |
| `updateById(id, data, options?)` | Update by primary key |
| `delete(where, options?)` | Hard delete matching records |
| `deleteById(id, options?)` | Hard delete by primary key |
| `count(where, options?)` | Count matching records |
| `exists(where, options?)` | Returns `true` if any record matches |
| `softDelete(where, options?)` | Sets `deletedAt` to now |
| `softDeleteById(id, options?)` | Soft delete by primary key |
| `nullifyBy(field, value, options?)` | Set field to `null` where field equals value |

#### FindAll Options

```ts
type FindAllOptions = {
  tx?: Transaction;        // Run within a transaction
  limit?: number;          // Default: 20, max: 100
  offset?: number;         // Default: 0
  softDeleted?: boolean;   // Include soft-deleted records (default: false)
  with?: { ... };          // Drizzle relational query "with" clause (requires queryKey)
  orderBy?: OrderByValue[]; // [{ field: 'createdAt', direction: 'desc' }]
};
```

#### Nullify FK

Set a foreign key column to `null` where it matches a given value. Useful when soft-deleting a parent but keeping child rows:

```ts
// Set categoryId = null on all transactions where categoryId = '123'
await transactionRepo.nullifyBy('categoryId', '123', { tx });
```

#### Transactions

All methods accept an optional `tx` in their options:

```ts
await db.transaction(async (tx) => {
  const user = await userRepo.create({ name: 'Alice', email: 'alice@example.com' }, { tx });
  await profileRepo.create({ userId: user.id }, { tx });
});
```

### BaseViewRepository (Materialized Views)

```ts
import { BaseViewRepository } from '@zeroxsolutions/db/postgres';
import { userSummaryView } from './views';

export class UserSummaryViewRepository extends BaseViewRepository<typeof userSummaryView> {
  constructor(db: PostgresJsDatabase) {
    super(db, userSummaryView);
  }
}

// Refresh the materialized view
await repo.refresh({ concurrently: true });
```

### Unit of Work & Transactional Outbox

The write-side implementation of the [`@zeroxsolutions/cosmic`](../cosmic) `IUnitOfWork` port.
`DrizzleUnitOfWork` runs a use case inside one `db.transaction`, handing it the aggregate repositories
bound to that transaction (built per run by `makeRepositories`); `DrizzleOutbox` stages an aggregate's
domain events into the `outboxTable` **in that same transaction**, so the aggregate rows and the event
rows commit atomically. A relay (`*-queue`/cron worker) later publishes unsent rows and marks them sent.

```ts
import { DrizzleUnitOfWork, DrizzleOutbox } from '@zeroxsolutions/db/postgres';

// built in the transport per invocation (the db client comes from the connection string)
const uow = new DrizzleUnitOfWork(db, (tx) => ({
  classes: new ClassRepository(tx),
  outbox: new DrizzleOutbox(tx),
}));

// a handler: aggregate write + staged events commit in ONE transaction
await uow.run(async (repos) => {
  await repos.classes.save(klass);
  await repos.outbox.stage(klass.pullEvents()); // rolls back with the write if anything throws
});
```

`outboxTable` columns: `id` (uuid v7), `type` (event discriminator), `payload` (`jsonb`), `occurredAt`,
and `publishedAt` (NULL until the relay sends it; indexed). The relay reads unsent rows with
`outbox.pullUnpublished(limit)` and acknowledges them with `outbox.markPublished(ids, publishedAt)`.

---

## Cloudflare D1 (SQLite)

The D1 adapter mirrors the PostgreSQL API but targets Cloudflare D1.

### Base Entity

```ts
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { baseTable, defaultIndexedBaseColumns } from '@zeroxsolutions/db/d1';

export const users = sqliteTable(
  'users',
  {
    ...baseTable,
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
  },
  (table) => defaultIndexedBaseColumns(table, 'users'),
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

---

## Utilities

Import from `@zeroxsolutions/db/utils`.

### Filter Builder

Converts typed filter descriptors into Drizzle `SQL` conditions:

```ts
import { buildFilterConditions } from '@zeroxsolutions/db/utils';

const condition = buildFilterConditions(users, [
  { field: 'name', operator: 'contains', value: 'alice' },
  { field: 'createdAt', operator: 'gte', value: '2024-01-01' },
]);
```

#### Supported Operators

| Operator | Description |
| -------- | ----------- |
| `equals` / `notEquals` | Exact match / not equal |
| `in` / `notIn` | Array membership |
| `contains` / `startsWith` / `endsWith` | Case-insensitive `ILIKE` |
| `gt` / `gte` / `lt` / `lte` | Numeric/date comparisons |
| `between` | Range (`from` / `to`, both optional) |
| `isNull` / `isNotNull` | Null checks |

### Order Builder

```ts
import { buildOrderBy } from '@zeroxsolutions/db/utils';

const clauses = buildOrderBy(users, [
  { field: 'createdAt', direction: 'desc' },
  { field: 'name', direction: 'asc' },
]);
```

### Field Whitelist Guard

Reject a `filter`/`sort` on any field outside a listable entity's whitelist **before** building SQL, so a
client can never filter or order by a hidden column (e.g. an access code). `QueryableFields<TSelect>` is keyed
to the row's `$inferSelect` type, so a renamed/removed column fails typecheck at the whitelist. The guard is
transport-agnostic — it throws a plain `Error` subclass (`InvalidQueryFilter` / `InvalidQuerySort`) carrying
only the offending field name; the calling service maps each error **type** to its HTTP status/code at its
own transport.

```ts
import {
  assertQueryableFields,
  InvalidQueryFilter,
  type QueryableFields,
} from '@zeroxsolutions/db/utils';

const USERS_QUERYABLE = {
  filterable: ['name', 'createdAt'],
  sortable: ['name', 'createdAt'],
} as const satisfies QueryableFields<typeof users.$inferSelect>;

// In a repository finder, before building SQL:
assertQueryableFields(query, USERS_QUERYABLE); // throws InvalidQueryFilter / InvalidQuerySort on a hidden field
```

### Zod Schemas

Validate and parse query parameters from HTTP requests:

```ts
import { baseQuerySchema, serializeQuery } from '@zeroxsolutions/db/utils';

// Parse incoming query string params (e.g. from Hono)
const query = baseQuerySchema.parse(c.req.query());
// query.filters is FilterValue[], query.orderBy is OrderByValue[]

// Serialize back for typed Hono clients
const raw = serializeQuery(query);
```

`baseQuerySchema` parses:
- `search` — optional string
- `limit` — integer 1–200, default `20`
- `offset` — integer ≥ 0, default `0`
- `filters` — JSON string → `FilterValue[]`
- `orderBy` — JSON string → `OrderByValue[]`

### Omit Constants

```ts
import { defaultSelectOmit, defaultInsertOmit } from '@zeroxsolutions/db/utils';

// Omit deletedAt from select responses
db.select(omit(users, defaultSelectOmit)).from(users);

// Omit id/createdAt/updatedAt/deletedAt from insert types
type InsertUser = Omit<typeof users.$inferInsert, keyof typeof defaultInsertOmit>;
```

### Pagination Constants

```ts
import { DEFAULT_PAGE_SIZE, DEFAULT_OFFSET, MAX_PAGE_SIZE } from '@zeroxsolutions/db/utils';
// DEFAULT_PAGE_SIZE = 20
// DEFAULT_OFFSET    = 0
// MAX_PAGE_SIZE     = 100
```

---

## Building

```bash
nx build db
```

## Testing

```bash
nx test db
```
