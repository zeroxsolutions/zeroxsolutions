## 10.8.1 (2026-11-15)

This was a version bump only for @zeroxsolutions/db to align it with other projects, there were no code changes.

## 10.8.0 (2026-11-12)

### 🚀 Features

- **db:** retry a container start that timed out binding its ports ([2bf5e18](https://github.com/zeroxsolutions/zeroxsolutions/commit/2bf5e18))

## 10.7.1 (2026-11-11)

This was a version bump only for @zeroxsolutions/db to align it with other projects, there were no code changes.

## 10.7.0 (2026-11-10)

### 🚀 Features

- **db:** add postgres versioned writes and their conflict readers ([b17548d](https://github.com/zeroxsolutions/zeroxsolutions/commit/b17548d))
- **db:** add d1 versioned writes and their conflict readers ([e75d0a5](https://github.com/zeroxsolutions/zeroxsolutions/commit/e75d0a5))

### 🩹 Fixes

- **db:** clip a stored constraint name at a character boundary ([d4d8b69](https://github.com/zeroxsolutions/zeroxsolutions/commit/d4d8b69))
- **db:** recognise a stale D1 write on an id with a SQL default ([07cdc61](https://github.com/zeroxsolutions/zeroxsolutions/commit/07cdc61))
- **db:** tighten the postgres conflict readers ([2026785](https://github.com/zeroxsolutions/zeroxsolutions/commit/2026785))
- **db:** stop the d1 conflict readers looping on a cyclic cause ([00cb565](https://github.com/zeroxsolutions/zeroxsolutions/commit/00cb565))
- **db:** anchor the stale guard's column name ([235b7ae](https://github.com/zeroxsolutions/zeroxsolutions/commit/235b7ae))

### 💅 Refactors

- **db:** share VersionedTable and Executor across subpaths ([4620ad2](https://github.com/zeroxsolutions/zeroxsolutions/commit/4620ad2))

### ❤️ Thank You

- luongvantuit

## 10.6.0 (2026-11-09)

### 🚀 Features

- **db:** start the disposable Postgres on node-postgres ([1e042d9](https://github.com/zeroxsolutions/zeroxsolutions/commit/1e042d9))
- **db:** take any drizzle Postgres driver, not only postgres-js ([0a2c323](https://github.com/zeroxsolutions/zeroxsolutions/commit/0a2c323))

### ❤️ Thank You

- luongvantuit

## 10.5.0 (2026-11-06)

### 🚀 Features

- **db:** let READS place a sort's NULL rows first or last ([3a92840](https://github.com/zeroxsolutions/zeroxsolutions/commit/3a92840))

### ❤️ Thank You

- luongvantuit

## 10.4.1 (2026-10-29)

### 🩹 Fixes

- **db:** hand runOnBackend's work a transaction of the db's own driver ([6aee510](https://github.com/zeroxsolutions/zeroxsolutions/commit/6aee510))

### ❤️ Thank You

- luongvantuit

## 10.4.0 (2026-10-28)

### 🚀 Features

- **db:** wait on a named blocking backend ([e241940](https://github.com/zeroxsolutions/zeroxsolutions/commit/e241940))

### ❤️ Thank You

- luongvantuit

## 10.3.1 (2026-10-21)

This was a version bump only for @zeroxsolutions/db to align it with other projects, there were no code changes.

## 10.3.0 (2026-10-20)

### 🚀 Features

- **db:** take a relation out of a read for a finder to load itself ([f57181e](https://github.com/zeroxsolutions/zeroxsolutions/commit/f57181e))

### ❤️ Thank You

- Lương Văn Tú

## 10.2.0 (2026-10-20)

### 🚀 Features

- **db:** hand a repository the condition a count under its options runs ([8030b5a](https://github.com/zeroxsolutions/zeroxsolutions/commit/8030b5a))

### ❤️ Thank You

- Lương Văn Tú

## 10.1.0 (2026-10-19)

### 🚀 Features

- **db:** hand a virtual name the request's own values as context ([3008328](https://github.com/zeroxsolutions/zeroxsolutions/commit/3008328))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú

# 10.0.0 (2026-10-18)

### 🚀 Features

- ⚠️ **db:** split the base repository as spring data does over a neutral read ([2b6fdba](https://github.com/zeroxsolutions/zeroxsolutions/commit/2b6fdba))

### ⚠️ Breaking Changes

- **db:** split the base repository as spring data does over a neutral read ([2b6fdba](https://github.com/zeroxsolutions/zeroxsolutions/commit/2b6fdba))
  `findOne`, `findAll(where)`, `findAllAndCount(where)`,
  `count(where)`, `exists`, `update`, `delete`, `softDelete` and `nullifyBy`
  are no longer public; reads take `read`, `filter`, `orderBy`, `limit` and
  `offset` in place of `fields`, `include`, `with`, `sort` and `filter`, have no
  `tx` and no default page window; `TableQuery`, `assertQueryableFields`,
  `buildFilterConditions`, `buildOrderBy`, the filter resolvers,
  `relationshipsOf` (now `relationsOf`) and the page-size constants are gone;
  `BaseRepository` takes `READS` as its fourth argument and
  `BaseViewRepository` its key columns as its third.

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú

## 9.5.0 (2026-10-16)

### 🚀 Features

- **db:** index the outbox's unpublished rows alone, by type and by time ([6f9dc0b](https://github.com/zeroxsolutions/zeroxsolutions/commit/6f9dc0b))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú

## 9.4.0 (2026-10-14)

### 🚀 Features

- **db:** export the forced container remove from its own subpath ([fade0ea](https://github.com/zeroxsolutions/zeroxsolutions/commit/fade0ea))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú

## 9.3.5 (2026-10-12)

### 🩹 Fixes

- **db:** let a view repository take the schema-typed client ([7a0621b](https://github.com/zeroxsolutions/zeroxsolutions/commit/7a0621b))

### ❤️ Thank You

- Claude Opus 5.5
- luongvantuit

## 9.3.4 (2026-10-07)

### 🩹 Fixes

- **db:** remove a disposable container in one forced call ([7abc4cb](https://github.com/zeroxsolutions/zeroxsolutions/commit/7abc4cb))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú

## 9.3.2 (2026-10-03)

This was a version bump only for @zeroxsolutions/db to align it with other projects, there were no code changes.

## 9.3.1 (2026-09-29)

This was a version bump only for @zeroxsolutions/db to align it with other projects, there were no code changes.

## 9.3.0 (2026-09-28)

### 🚀 Features

- **db:** read a table's relationship names off the schema ([2a8045f](https://github.com/zeroxsolutions/zeroxsolutions/commit/2a8045f))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 9.2.0 (2026-09-28)

### 🚀 Features

- **db:** resolve a relationship filter against its foreign-key column ([32903ba](https://github.com/zeroxsolutions/zeroxsolutions/commit/32903ba))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 9.1.0 (2026-09-27)

### 🚀 Features

- **db:** order by a path no column holds, and admit resolved names ([bc10882](https://github.com/zeroxsolutions/zeroxsolutions/commit/bc10882))
- **db:** resolve a filter path no column holds through its own expression ([4627742](https://github.com/zeroxsolutions/zeroxsolutions/commit/4627742))

### 🩹 Fixes

- **db:** parenthesize a resolved condition and read resolvers by own key ([56bb1e4](https://github.com/zeroxsolutions/zeroxsolutions/commit/56bb1e4))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Claude Sonnet 5
- Lương Văn Tú

## 9.0.1 (2026-09-27)

### 🩹 Fixes

- **db:** print a disposable Postgres's warnings as one line and drop its notices ([3d89ca1](https://github.com/zeroxsolutions/zeroxsolutions/commit/3d89ca1))
- **db:** break a sort tie with the primary key on every D1 page ([6e89041](https://github.com/zeroxsolutions/zeroxsolutions/commit/6e89041))
- **db:** break a sort tie with the primary key on every Postgres page ([3e4a245](https://github.com/zeroxsolutions/zeroxsolutions/commit/3e4a245))
- **db:** derive a total order from a sort and the table's primary key ([d98d780](https://github.com/zeroxsolutions/zeroxsolutions/commit/d98d780))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

# 7.0.0 (2026-09-16)

### 🩹 Fixes

- ⚠️ **db:** take zod and drizzle-orm from the host, not a second copy ([128a772](https://github.com/zeroxsolutions/zeroxsolutions/commit/128a772))

### ⚠️ Breaking Changes

- **db:** take zod and drizzle-orm from the host, not a second copy ([128a772](https://github.com/zeroxsolutions/zeroxsolutions/commit/128a772))
  `zod` and `drizzle-orm` are peer dependencies now. A consumer
  already installing both is unaffected; one that relied on db to drag them in
  must declare them itself.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- luongvantuit

## 6.0.1 (2026-09-13)

This was a version bump only for @zeroxsolutions/db to align it with other projects, there were no code changes.

# 6.0.0 (2026-09-13)

### 🚀 Features

- ⚠️ **db:** load a read's fieldsets and include paths off the schema ([90cbd8c](https://github.com/zeroxsolutions/zeroxsolutions/commit/90cbd8c))

### ⚠️ Breaking Changes

- **db:** load a read's fieldsets and include paths off the schema ([90cbd8c](https://github.com/zeroxsolutions/zeroxsolutions/commit/90cbd8c))
  `include` and `fields` are typed by `TableQuery`, so an
  unguarded `string[]` no longer compiles where the schema generics are given;
  `buildRelationalWith` is replaced by `buildRelationalRead`; the view
  repository's finders take `FindAllViewOptions` / `FindOneViewOptions`, which
  carry no `sort`, `with`, `include` or `softDeleted`.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

# 5.0.0 (2026-09-10)

### 🚀 Features

- **db:** the disposable Postgres publishes the address it dialled ([890a690](https://github.com/zeroxsolutions/zeroxsolutions/commit/890a690))

### 🩹 Fixes

- ⚠️ **db:** the audit columns store an instant, not a wall clock ([8760d45](https://github.com/zeroxsolutions/zeroxsolutions/commit/8760d45))

### ⚠️ Breaking Changes

- **db:** the audit columns store an instant, not a wall clock ([8760d45](https://github.com/zeroxsolutions/zeroxsolutions/commit/8760d45))
  every Postgres consumer must run `drizzle:generate` and apply the
  migration it emits. Read that SQL before committing it: a bare `ALTER COLUMN ... SET DATA
  TYPE timestamptz` reinterprets existing values in the session's time zone, so a store
  holding rows needs `USING <column> AT TIME ZONE 'UTC'` written explicitly rather than the
  server default. A consumer that bumps without migrating keeps its old columns and gets the
  new type only on tables it creates afterwards, which is the state this is worth a major to
  avoid.
  Refs: #3

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 4.0.7 (2026-09-07)

Version bump only, to take the repackaged `@zeroxsolutions/response` and `@zeroxsolutions/query`.

## 4.0.6 (2026-09-07)

This was a version bump only for @zeroxsolutions/db to align it with other projects, there were no code changes.

## 4.0.5 (2026-09-07)

### 💅 Refactors

- ⚠️ **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))

### ⚠️ Breaking Changes

- **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))
  `@zeroxsolutions/response/http`, `@zeroxsolutions/query/http`
  and `@zeroxsolutions/server/hono/http` are gone, and the surviving `/jsonapi`
  and `/hono` subpaths move to the package root. Every import drops its subpath.

### ❤️ Thank You

- Lương Văn Tú

## 4.0.4 (2026-09-07)

This was a version bump only for @zeroxsolutions/db to align it with other projects, there were no code changes.

## 4.0.3 (2026-09-03)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/query to 0.2.4

## 4.0.2 (2026-09-03)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/query to 0.2.3

## 4.0.1 (2026-09-02)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/query to 0.2.2

# 4.0.0 (2026-09-01)

### 🚀 Features

- ⚠️ **db:** let each table declare its own id column ([eca4aca](https://github.com/zeroxsolutions/zeroxsolutions/commit/eca4aca))

### ⚠️ Breaking Changes

- **db:** let each table declare its own id column ([eca4aca](https://github.com/zeroxsolutions/zeroxsolutions/commit/eca4aca))
  `baseTable` is removed - take `idColumn` and spread
  `timestamps`. `defaultIndexedBaseColumns` is now `timestampIndexes` and
  `BaseTableShape` is `TimestampColumns`; both were named for the removed concept.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 3.3.1 (2026-09-01)

### 🩹 Fixes

- **db:** run the test containers on the engine the system deploys ([55f4f8c](https://github.com/zeroxsolutions/zeroxsolutions/commit/55f4f8c))

### ❤️ Thank You

- Lương Văn Tú

## 3.3.0 (2026-08-31)

### 🚀 Features

- **db:** publish a disposable-postgres test seam from ./testing ([95efbe6](https://github.com/zeroxsolutions/zeroxsolutions/commit/95efbe6))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 3.2.11 (2026-08-29)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/cosmic to 0.3.1
- Updated @zeroxsolutions/query to 0.2.1

## 3.2.10 (2026-08-28)

### 💅 Refactors

- state an explicit return type on every function ([8ee4264](https://github.com/zeroxsolutions/zeroxsolutions/commit/8ee4264))

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/cosmic to 0.3.0

### ❤️ Thank You

- Lương Văn Tú

## 3.2.9 (2026-08-28)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/cosmic to 0.2.1

## 3.2.8 (2026-08-28)

### 🩹 Fixes

- **db,response:** stop advertising a root entry neither package has ([18abe7e](https://github.com/zeroxsolutions/zeroxsolutions/commit/18abe7e))

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/query to 0.2.0

### ❤️ Thank You

- Lương Văn Tú

## 3.2.7 (2026-08-16)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/query to 0.1.0

## 3.2.6 (2026-08-15)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/jsonapi to 0.5.0

## 3.2.5 (2026-08-15)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/jsonapi to 0.4.1

## 3.2.4 (2026-08-14)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/jsonapi to 0.4.0

## 3.2.3 (2026-08-14)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/cosmic to 0.2.0

## 3.2.2 (2026-08-14)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/cosmic to 0.1.3

## 3.2.1 (2026-08-14)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/cosmic to 0.1.2

## 3.2.0 (2026-08-14)

### 🚀 Features

- **db:** add defaultResponseOmit for the wire read projection ([50b3681](https://github.com/zeroxsolutions/zeroxsolutions/commit/50b3681))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 3.1.1 (2026-08-08)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/jsonapi to 0.3.1

## 3.1.0 (2026-08-08)

### 🚀 Features

- **db:** execute an include path list against the relational schema ([7a438e3](https://github.com/zeroxsolutions/zeroxsolutions/commit/7a438e3))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- luongvantuit

# 3.0.0 (2026-08-08)

### 🚀 Features

- ⚠️ **db:** speak the wire's query vocabulary, and only it ([12801f0](https://github.com/zeroxsolutions/zeroxsolutions/commit/12801f0))

### ⚠️ Breaking Changes

- **db:** speak the wire's query vocabulary, and only it ([12801f0](https://github.com/zeroxsolutions/zeroxsolutions/commit/12801f0))
  `FindAllOptions.orderBy` is now `sort` and `FilterQuery.filters`
  is now `filter`, in both the Postgres and D1 dialects. `baseQuerySchema`,
  `BaseQuery`, `OrderByValue` and `orderByValueSchema` are removed; a sort clause
  is `SortField` from `@zeroxsolutions/jsonapi`. No alias is left behind.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- luongvantuit

## 2.0.5 (2026-08-08)

### 🩹 Fixes

- **db:** declare the query types once, in the package that owns the wire ([1c3498c](https://github.com/zeroxsolutions/zeroxsolutions/commit/1c3498c))
- **db:** cap limit at the page size the repository actually serves ([8fd0feb](https://github.com/zeroxsolutions/zeroxsolutions/commit/8fd0feb))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- luongvantuit

## 2.0.4 (2026-08-08)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/jsonapi to 0.3.0

## 2.0.3 (2026-08-07)

### 🩹 Fixes

- **db:** drop the undefined-valued filter branch that no OpenAPI doc can carry ([a545440](https://github.com/zeroxsolutions/zeroxsolutions/commit/a545440))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- luongvantuit

## 2.0.2 (2026-08-07)

### 🩹 Fixes

- **db:** coerce limit and offset, which arrive as strings on the wire ([2eb5f29](https://github.com/zeroxsolutions/zeroxsolutions/commit/2eb5f29))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- luongvantuit

## 2.0.1 (2026-08-07)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/cosmic to 0.1.1

# 2.0.0 (2026-08-06)

### 🚀 Features

- **db:** hold FilterNode to the wire package's FilterTree at typecheck ([fb2a9a6](https://github.com/zeroxsolutions/zeroxsolutions/commit/fb2a9a6))
- ⚠️ **db:** carry filters as a tree and refuse an inapplicable one ([1706c52](https://github.com/zeroxsolutions/zeroxsolutions/commit/1706c52))

### ⚠️ Breaking Changes

- **db:** carry filters as a tree and refuse an inapplicable one ([1706c52](https://github.com/zeroxsolutions/zeroxsolutions/commit/1706c52))
  `buildFilterConditions` takes one options object;
  `filters` is a `FilterNode[]` tree; `baseQuerySchema` validates decoded
  objects and has no `search`; `serializeQuery` is removed - rendering the
  wire belongs to whoever owns the wire.

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/jsonapi to 0.2.0

### ❤️ Thank You

- Claude Opus 5 (1M context)
- luongvantuit

## 1.4.0 (2026-07-08)

### 🚀 Features

- **db:** add assertQueryableFields guard + InvalidQueryFilter/InvalidQuerySort ([063569d](https://github.com/zeroxsolutions/zeroxsolutions/commit/063569d))

### ❤️ Thank You

- Claude Opus 4.8 (1M context)
- Lương Văn Tú

## 1.3.1 (2026-07-08)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/cosmic to 0.1.0

## 1.3.0 (2026-07-08)

### 🚀 Features

- **db:** add QueryableFields<T> query-field whitelist type ([b9501a5](https://github.com/zeroxsolutions/zeroxsolutions/commit/b9501a5))

### ❤️ Thank You

- Claude Opus 4.8 (1M context)
- Lương Văn Tú

## 1.2.0 (2026-07-07)

### 🚀 Features

- **db:** add DrizzleUnitOfWork + transactional outbox ([fd95f5b](https://github.com/zeroxsolutions/zeroxsolutions/commit/fd95f5b))
- **db:** app-assigned uuid v7 default on both baseTables ([0f943b6](https://github.com/zeroxsolutions/zeroxsolutions/commit/0f943b6))

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/cosmic to 0.0.2

### ❤️ Thank You

- Claude Opus 4.8 (1M context)
- Lương Văn Tú

## 1.1.8 (2026-06-30)

### 🚀 Features

- **db:** set node module & moduleResolution to nodenext ([8400ef2](https://github.com/zeroxsolutions/zeroxsolutions/commit/8400ef2))

### ❤️ Thank You

- Lương Văn Tú

## 1.1.7 (2026-06-30)

### 🚀 Features

- **node:** set type is module ([a82462e](https://github.com/zeroxsolutions/zeroxsolutions/commit/a82462e))

### ❤️ Thank You

- Lương Văn Tú

## 1.1.6 (2026-06-30)

### 🚀 Features

- **postgres:** update defaultIndexedBaseColumns use ExtraConfigColumn ([6cd314b](https://github.com/zeroxsolutions/zeroxsolutions/commit/6cd314b))

### ❤️ Thank You

- Lương Văn Tú

## 1.1.5 (2026-06-28)

### 🚀 Features

- **jest:** set pass with no test ([7652f12](https://github.com/zeroxsolutions/zeroxsolutions/commit/7652f12))
- **nx:** cleanup configuration ([7946212](https://github.com/zeroxsolutions/zeroxsolutions/commit/7946212))
- **db:** add nullifyBy method to BaseRepository ([e08d2b7](https://github.com/zeroxsolutions/zeroxsolutions/commit/e08d2b7))
- **release:** enhance release configuration with changelog and conventional commit types ([ee75d65](https://github.com/zeroxsolutions/zeroxsolutions/commit/ee75d65))

### 🩹 Fixes

- **db:** use relative imports and add dist fallback to subpath exports ([e9e56b1](https://github.com/zeroxsolutions/zeroxsolutions/commit/e9e56b1))

### ❤️ Thank You

- Claude Opus 4.6 (1M context)
- Claude Sonnet 4.6
- Lương Văn Tú

## 1.1.3 (2026-03-26)

### 🚀 Features

- **common:** initialize common package with basic structure and configurations ([f414bcd](https://github.com/zeroxsolutions/zeroxsolutions/commit/f414bcd))

### 📖 Documentation

- update README files for improved clarity and structure ([704b711](https://github.com/zeroxsolutions/zeroxsolutions/commit/704b711))

### ❤️ Thank You

- Lương Văn Tú

## 1.1.2 (2026-03-23)

### 🩹 Bug Fixes

- switch module resolution from bundler to nodenext for strict ESM compliance ([bf3750f](https://github.com/zeroxsolutions/zeroxsolutions/commit/bf3750f))

### ❤️ Thank You

- Lương Văn Tú

## 1.1.1 (2026-03-20)

### 🚀 Features

- **db:** add nullifyBy method to BaseRepository ([e08d2b7](https://github.com/zeroxsolutions/zeroxsolutions/commit/e08d2b7))

### 📖 Documentation

- fix method naming to follow convention (findOneByEmail) ([5b8f6c5](https://github.com/zeroxsolutions/zeroxsolutions/commit/5b8f6c5))
- add nullifyBy usage example to README ([2ea72f2](https://github.com/zeroxsolutions/zeroxsolutions/commit/2ea72f2))
- add nullifyBy to BaseRepository README ([cc2ae11](https://github.com/zeroxsolutions/zeroxsolutions/commit/cc2ae11))

### ❤️ Thank You

- Claude Opus 4.6 (1M context)
- Lương Văn Tú

## 1.1.0 (2026-03-20)

This was a version bump only for @zeroxsolutions/db to align it with other projects, there were no code changes.

## 1.0.3 (2026-03-06)

### 🩹 Bug Fixes

- **tsconfig:** switch moduleResolution to bundler for correct ESM type resolution ([b956e42](https://github.com/zeroxsolutions/zeroxsolutions/commit/b956e42))

### ❤️ Thank You

- Claude Sonnet 4.6
- Lương Văn Tú

## 1.0.2 (2026-03-06)

### 🩹 Bug Fixes

- **db:** use relative imports and add dist fallback to subpath exports ([e9e56b1](https://github.com/zeroxsolutions/zeroxsolutions/commit/e9e56b1))

### ❤️ Thank You

- Claude Sonnet 4.6
- Lương Văn Tú

## 1.0.1 (2026-03-02)

### 🚀 Features

- **release:** enhance release configuration with changelog and conventional commit types ([ee75d65](https://github.com/zeroxsolutions/zeroxsolutions/commit/ee75d65))

### ❤️ Thank You

- Lương Văn Tú
