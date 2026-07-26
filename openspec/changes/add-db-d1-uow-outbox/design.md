## Context

`@zeroxsolutions/db` has a complete Postgres variant (`./postgres`: entity, repository, `DrizzleUnitOfWork`, `DrizzleOutbox`, `outboxTable`) but its D1 variant (`./d1`) ships only entity + repository. AffiTrack chose D1 and its write contexts must follow the cosmic write pattern, which needs the UoW + outbox drivers on D1.

D1 does NOT support interactive transactions. Verified: drizzle issues [#2463](https://github.com/drizzle-team/drizzle-orm/issues/2463) and [#4212](https://github.com/drizzle-team/drizzle-orm/issues/4212) confirm `db.transaction()` is unsupported on D1; the [D1 batch docs](https://developers.cloudflare.com/d1/worker-api/d1-database/) state batched statements are an atomic transaction (all succeed or all roll back), but non-interactive. See also [Oskar Dudycz - D1 transaction tradeoffs](https://event-driven.io/en/cloudflare_d1_transactions_and_tradeoffs/).

So the D1 UoW cannot mirror Postgres's `db.transaction(tx => work(repos))` (an interactive closure that loads inside the tx). It must be a batch-collect write unit.

## Goals / Non-Goals

**Goals:**
- D1 `DrizzleD1UnitOfWork` implementing the same `IUnitOfWork<TRepositories>` port as Postgres.
- Aggregate save + outbox stage commit atomically via one D1 `batch()`.
- D1 `outboxTable` + `DrizzleOutbox` mirroring the Postgres outbox surface.
- A cosmic command handler runs unmodified on either driver.

**Non-Goals:**
- Interactive transactions on D1 (impossible; documented).
- Optimistic locking implementation (documented forward path for load-then-write).
- Postgres variant changes.
- AffiTrack context adoption.

## Decisions

### D1. Batch-collect unit-of-work (not an interactive closure)

`DrizzleD1UnitOfWork.run(work)` constructs a per-run collector of prepared write statements and hands `work` a set of repositories bound to that collector. Repository mutators (`save` / `insert` / `update` / `delete`) and `outbox.stage` push prepared statements into the collector instead of executing immediately. After `work` resolves, the collector flushes via one D1 `batch()`. If `work` throws, nothing flushes (equivalent to rollback).

```
uow.run(async (repos) => {
  await repos.links.save(link);              // pushes prepared insert/update
  await repos.outbox.stage(link.pullEvents()); // pushes prepared inserts
});                                          // -> flush [save, ...stage] as ONE batch() (atomic)
```

Mechanism: drizzle queries expose `.prepare()` returning a prepared statement the collector can hold; D1 `batch()` accepts an array of prepared statements and runs them atomically. The D1 `BaseRepository` gains (or the UoW provides) a collect-capable path so the same repository works both standalone (immediate exec) and inside a UoW (collect).

This honors the core `unit-of-work-and-outbox` guarantee - aggregate rows and outbox rows commit together - while accepting the documented limitation below.

### D2. Same port, weaker isolation (documented)

`DrizzleD1UnitOfWork` implements `IUnitOfWork<TRepositories>` from `@zeroxsolutions/cosmic`, so cosmic handlers are driver-agnostic. The Postgres impl additionally gives a consistent read-snapshot (because `db.transaction` isolates reads); the D1 impl does NOT - reads inside `work` execute immediately against current data. The port contract is "run work; commit writes atomically," which D1 honors. Load-then-write consistency (read-modify-write races) is handled by optimistic locking when a context needs it.

### D3. Optimistic locking is the forward path (documented, not built)

For a load-then-write flow needing consistency, the aggregate carries a `version` column and the save statement is `UPDATE ... WHERE id = ? AND version = ?`; zero rows updated means a conflict -> retry. This is documented as the forward pattern; not implemented in this change (AffiTrack's v1 writes are inserts/appends that do not need it).

### D4. outboxTable (SQLite) + DrizzleOutbox

`outboxTable` uses `sqliteTable` (drizzle SQLite core) with: `id` text PK uuid v7 via `$defaultFn(() => uuidv7())`, `type` text, `payload` text (SQLite has no native jsonb), `occurredAt`/`publishedAt` integer timestamps (SQLite) or text ISO. `DrizzleOutbox` mirrors the Postgres class: `stage` builds inserts into the collector (so it rides the batch), `pullUnpublished(limit)` and `markPublished(ids, publishedAt)` are the relay side.

### D5. Confirmed API shape (grounded, recorded for implementation)

- D1 `batch()` is atomic: "batched statements are SQL transactions... if a statement fails, an error is thrown and all statements are rolled back" ([D1 docs](https://developers.cloudflare.com/d1/worker-api/d1-database/)).
- drizzle `db.transaction(callback)` is NOT supported on D1 ([#2463](https://github.com/drizzle-team/drizzle-orm/issues/2463), [#4212](https://github.com/drizzle-team/drizzle-orm/issues/4212)).
- To verify at implementation: the exact drizzle-orm/d1 surface for submitting a prepared-statement array atomically - whether `DrizzleD1Database` exposes a `.batch([...prepared])` mirroring the binding, or the UoW must reach the underlying D1 binding's `batch()`. Record the confirmed shape in a code comment.

## Risks / Trade-offs

- **Collect-mode complexity**: Postgres's UoW is 22 lines (`db.transaction`); D1's needs a collector + collect-capable repository path. More code, more test surface. Mitigation: TDD the atomicity/rollback behavior; keep the collector minimal.
- **No read-snapshot**: a handler that loads, decides, then writes is subject to lost-update without optimistic locking. Mitigation: documented; AffiTrack v1 writes avoid this; add optimistic locking when a context needs it.
- **drizzle D1 batch API shape**: confirm whether `DrizzleD1Database.batch` exists or the raw binding is needed. Mitigation: verify against installed drizzle-orm; isolate to the UoW.
- **Outbox relay on D1**: the relay (`pullUnpublished` + `markPublished`) is not atomic across the pull/mark pair on D1 (no interactive tx) - at-least-once delivery + idempotent consumers already required by `unit-of-work-and-outbox`, so this is consistent with the existing contract.

## State Model

Per-invocation write unit (stateless across requests; built per invocation like the Drizzle client):

```
   uow.run(work) begins
        |
        v
   [ COLLECTING ] -- work runs; mutators push prepared statements; reads execute immediately
        |
   work resolves
        |
        v
   [ FLUSHING ] -- one D1 batch() of all collected statements
        |
   +----+----+
   |         |
   v         v
 [ COMMITTED ]  [ ROLLED BACK ]  (batch failed or work threw; nothing persisted)
```

## Migration Plan

1. Worktree + `feat/db-d1-write` in `zeroxsolutions`.
2. Add `src/base/d1/outbox-table.ts` + `outbox.ts` (mirror Postgres, SQLite types).
3. Add `src/base/d1/unit-of-work.ts` (`DrizzleD1UnitOfWork`, batch-collect) + the repository collect path.
4. Update `src/base/d1/index.ts` exports; verify the `./d1` subpath now ships the write side.
5. Retained tests: atomicity (save + stage commit together), rollback (a failing statement aborts all), cross-driver (a cosmic handler runs on Postgres and D1 unchanged).
6. README note: D1 has no interactive tx; document the limitation + optimistic-locking forward path.
7. Minor version bump via Nx Release.

## Open Questions

- Exact drizzle-orm/d1 batch surface (`.batch([...])` vs raw binding) - confirm against installed types.
- Whether the D1 `BaseRepository` should gain an intrinsic collect mode, or the UoW provides a thin collect-capable wrapper (preferred - keeps the repository usable standalone).
- Outbox timestamp column type on SQLite (integer epoch vs text ISO) - match the base table convention.
