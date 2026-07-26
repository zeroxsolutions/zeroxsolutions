## 1. outbox (D1/SQLite)

- [ ] 1.1 On a worktree + `feat/db-d1-write` in the `zeroxsolutions` repo, add `src/base/d1/outbox-table.ts`: `sqliteTable` with uuid v7 id (`$defaultFn`), `type` text, `payload` text, `occurredAt`, nullable `publishedAt` (match the base table timestamp convention).
- [ ] 1.2 Add `src/base/d1/outbox.ts`: `DrizzleOutbox` mirroring the Postgres class (`stage` / `pullUnpublished(limit)` / `markPublished(ids, publishedAt)`), executing against a D1 executor; `stage` builds inserts suitable for the collect path.

## 2. Unit-of-work (batch-collect)

- [ ] 2.1 Decide and implement the collect mechanism (preferred: a UoW-scoped collect-capable wrapper over the D1 repository, so the repository stays usable standalone).
- [ ] 2.2 Confirm the drizzle-orm/d1 batch surface against installed types (`DrizzleD1Database.batch([...])` vs the raw binding); record the confirmed shape in a code comment.
- [ ] 2.3 Implement `src/base/d1/unit-of-work.ts`: `DrizzleD1UnitOfWork<TSchema, TRepositories>` implementing `IUnitOfWork<TRepositories>` from `@zeroxsolutions/cosmic`. `run(work)` runs work with collectors; mutators and `outbox.stage` push prepared statements; on resolve, flush one D1 `batch()`; on throw, flush nothing.
- [ ] 2.4 Update `src/base/d1/index.ts` to export `DrizzleD1UnitOfWork`, `DrizzleOutbox`, `outboxTable`.

## 3. Tests (TDD, retained)

- [ ] 3.1 Atomicity test: a handler that saves an aggregate and stages events commits both via one batch (rows present after `run`).
- [ ] 3.2 Rollback test: a failing statement in the batch leaves no aggregate row and no outbox row.
- [ ] 3.3 Cross-driver test: one cosmic command handler (depending only on `IUnitOfWork`) runs unchanged against a Postgres-backed UoW and a D1-backed UoW (fakes/miniflare as appropriate).
- [ ] 3.4 Outbox relay test: `pullUnpublished(limit)` returns NULL-`publishedAt` rows ordered by `occurredAt`; `markPublished(ids, now)` sets `publishedAt` on exactly those ids.

## 4. Documentation

- [ ] 4.1 Add a README section: D1 has no interactive transactions; the D1 UoW is a batch-collect write unit with no read-snapshot inside `work`; load-then-write consistency uses optimistic locking (forward path, with a short sketch).

## 5. Validation

- [ ] 5.1 `nx lint build test @zeroxsolutions/db` green in the `zeroxsolutions` repo.
- [ ] 5.2 `./d1` subpath now exports the write side (`DrizzleD1UnitOfWork`, `DrizzleOutbox`, `outboxTable`); `./postgres` unchanged.
- [ ] 5.3 Atomicity + rollback + cross-driver tests green and retained.
- [ ] 5.4 Nx Release minor version bump (additive).
