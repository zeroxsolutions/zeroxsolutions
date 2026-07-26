## Scope

Complete the write side of `@zeroxsolutions/db`'s D1 variant: `outboxTable`, `DrizzleOutbox`, and `DrizzleD1UnitOfWork` (batch-collect, implementing cosmic `IUnitOfWork`). Implementation in the `zeroxsolutions` repo; consumed via `catalog:`. No AffiTrack context adoption here.

## Covers

Task IDs: `1.1`-`1.2`, `2.1`-`2.4`, `3.1`-`3.4`, `4.1`, `5.1`-`5.4`.

Validation Focus items: `VF-atomicity`, `VF-rollback`, `VF-cross-driver`, `VF-outbox-relay`, `VF-limitation-docs`.

## Plan Type

full

The change redefines how cosmic writes work on D1 (no interactive tx), is validation-intensive (atomicity is the whole point), and touches a shared house lib.

## Execution Strategy

tdd-required

Atomicity and rollback are the value; tests drive and prove the behavior before the mechanism is considered done.

## Ordered Steps

1. **Confirm drizzle D1 batch surface** (`2.2`): against installed types, determine whether `DrizzleD1Database.batch([...prepared])` exists or the UoW must reach the raw binding; record it.
2. **Red - atomicity test** (`3.1`): a handler saves an aggregate + stages events; assert both rows present after `run`.
3. **Implement outbox table + DrizzleOutbox** (`1.1`, `1.2`): SQLite table; `stage`/`pullUnpublished`/`markPublished` on a D1 executor.
4. **Implement collect mechanism** (`2.1`): UoW-scoped collect wrapper (preferred) over the D1 repository.
5. **Implement DrizzleD1UnitOfWork** (`2.3`): `run` collects then flushes one `batch()`; throw -> no flush.
6. **Red -> green rollback test** (`3.2`): a failing statement aborts the batch (no rows persisted).
7. **Cross-driver test** (`3.3`): one cosmic handler runs unchanged on Postgres and D1.
8. **Outbox relay test** (`3.4`): pull/mark behavior.
9. **Exports + README** (`2.4`, `4.1`): export the write side from `./d1`; document the D1 limitation + optimistic-locking forward path.
10. **Final validation** (`5.1`-`5.4`): lint/build/test green; subpath exports correct; Nx Release minor bump.

## Validation Per Step

1. Confirmed drizzle D1 batch API cited in-code from installed types.
2. Atomicity test fails red before the UoW exists.
3. outbox table builds; `DrizzleOutbox` methods typed against D1.
4. Collect wrapper lets mutators push prepared statements without executing.
5. Atomicity test green; one `batch()` flushes save + stage together.
6. Rollback test green; a failing statement leaves zero rows.
7. Cross-driver test green; handler source identical across drivers.
8. Outbox relay test green; pull/mark correct.
9. `./d1` exports the write side; README documents the limitation.
10. `nx lint build test @zeroxsolutions/db` green; minor version bumped.

## Files / Owners

`zeroxsolutions` repo:
- `packages/db/src/base/d1/outbox-table.ts`
- `packages/db/src/base/d1/outbox.ts`
- `packages/db/src/base/d1/unit-of-work.ts`
- `packages/db/src/base/d1/index.ts` (exports)
- `packages/db/src/base/d1/unit-of-work.spec.ts` (and outbox spec)
- possibly a collect-wrapper file under `src/base/d1/`
- `packages/db/README.md` (limitation note)
- `packages/db/package.json` (version bump via Nx Release)

Owner: implementer subagent (in `zeroxsolutions`).

## Completion Checkpoint

The D1 variant exports a UoW + outbox whose atomicity and rollback are proven by retained tests, that honor the same `IUnitOfWork` port as Postgres (one cosmic handler runs on both unchanged), with the no-interactive-tx limitation documented; `nx lint build test` green; minor version bumped.

## Completion Verification

Verification Mode is `retained-required`, so retained evidence must exist:
- Atomicity + rollback + cross-driver + outbox relay test output in the `zeroxsolutions` repo.
- A snippet confirming one `batch()` flushes save + stage together.
- README section documenting the D1 limitation and the optimistic-locking forward path.
- `nx lint build test @zeroxsolutions/db` output; Nx Release changelog entry.

## Delegation Units

- **Unit A - D1 write side**: owns the whole `src/base/d1/` write addition + tests + README; writes back by checking off `tasks.md` items and recording verification evidence.

## Worktree Units

- Unit A runs in a worktree on `feat/db-d1-write` in the `zeroxsolutions` repo.

## Isolation Reason

The package is a shared house lib; the change edits shared workspace config on version bump, so it must run serialized on its own worktree per `worktree-per-task`.

## Finish Checklist

- [ ] `outboxTable` + `DrizzleOutbox` (D1) implemented.
- [ ] `DrizzleD1UnitOfWork` (batch-collect) implements `IUnitOfWork`; collect mechanism decided.
- [ ] Atomicity + rollback + cross-driver + outbox relay tests retained and green.
- [ ] `./d1` exports the write side; `./postgres` unchanged.
- [ ] README documents the D1 limitation + optimistic-locking forward path.
- [ ] `nx lint build test @zeroxsolutions/db` green; minor version bumped.
- [ ] Open questions (drizzle batch surface, collect mechanism, timestamp type) dispositioned.

## Delivery Handoff

Residual notes for AffiTrack Phase 1 (and other D1 products): cosmic write handlers work on D1 unchanged, but a handler that loads-then-writes with consistency needs optimistic locking (forward path, documented). The outbox relay pull/mark is not atomic across the pair on D1 - consumers remain idempotent (already required).

## Execution Notes

<!-- apply-time writeback may append here without overwriting Manual Adjustments -->

## Manual Adjustments

None.
