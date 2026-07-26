## Why

`@zeroxsolutions/db` ships a complete Postgres variant (`./postgres`) but its D1 variant (`./d1`) only has `entity` + `repository` - it is missing the write side: `DrizzleUnitOfWork`, `DrizzleOutbox`, and `outboxTable`. AffiTrack chose D1, and its write contexts must follow the cosmic write pattern (`unit-of-work-and-outbox`, `message-bus-and-handlers`), which needs those drivers. Without them, D1 contexts cannot persist an aggregate write and its staged domain events atomically.

D1 has no interactive transactions (verified against docs and drizzle issues #2463 / #4212) - only `batch()`. So this is NOT a mirror of the Postgres UoW; it is a D1-appropriate batch-collect write unit.

## What Changes

- Extend `@zeroxsolutions/db`'s `./d1` subpath with:
  - `outboxTable` - a SQLite table (text payload, uuid v7 id via app-side `$defaultFn`, nullable `publishedAt`).
  - `DrizzleOutbox` - `stage` / `pullUnpublished` / `markPublished` on a D1 executor (mirrors the Postgres outbox).
  - `DrizzleD1UnitOfWork` - implements cosmic `IUnitOfWork<TRepositories>` via batch-collect: repositories collect write statements during `work`, then flush atomically via D1 `batch()`; reads execute immediately; outbox `stage` rides the same batch.
- Document the D1 limitation: no interactive tx, so the D1 UoW does NOT provide a consistent read-snapshot inside `work`. Load-then-write consistency is handled by optimistic locking (forward-looking, not implemented here).

Implementation lands in the `zeroxsolutions` repo (where `@zeroxsolutions/db` lives); consumed via `catalog:`.

## Success Criteria

- `@zeroxsolutions/db/d1` exports `DrizzleD1UnitOfWork`, `DrizzleOutbox`, `outboxTable`.
- A write handler using the D1 UoW commits the aggregate save and the outbox stage atomically in one `batch()`; a mid-batch failure rolls back both.
- `DrizzleD1UnitOfWork` implements the same `IUnitOfWork<TRepositories>` port (from `@zeroxsolutions/cosmic`) as the Postgres variant, so a cosmic command handler runs unmodified on either driver.
- A failing statement in the batch aborts the whole batch (atomicity proven by a retained test).
- The D1 interactive-tx limitation and the optimistic-locking forward path are documented in the package README and a code comment.

## Non-Goals

- No interactive transaction support on D1 (architecturally impossible; documented, not solved).
- No optimistic-locking implementation in this change (documented as the forward path; batch-collect + outbox are the scope).
- No change to the Postgres variant.
- No AffiTrack context adoption (separate change).

## Capabilities

### New Capabilities

- `db-d1-unit-of-work`: the D1 `DrizzleD1UnitOfWork` - a batch-collect write unit implementing cosmic `IUnitOfWork`, committing aggregate + outbox atomically via `batch()`.
- `db-d1-outbox`: the D1 `outboxTable` + `DrizzleOutbox` - the transactional outbox for D1.

### Modified Capabilities

- None.

## Impact

- `zeroxsolutions/packages/db`: new files under `src/base/d1/` (`unit-of-work.ts`, `outbox.ts`, `outbox-table.ts`); update `src/base/d1/index.ts` exports; the D1 repository (or a UoW-scoped wrapper) gains a statement-collect path.
- `@zeroxsolutions/db` minor version bump (additive: new exports under `./d1`).
- New retained test: `src/base/d1/unit-of-work.spec.ts` (atomicity + rollback).
- README note on the D1 interactive-tx limitation.
- Consumers (AffiTrack Phase 1 write contexts) import `@zeroxsolutions/db/d1`.
