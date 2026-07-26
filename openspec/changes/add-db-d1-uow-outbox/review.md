## Readiness Decision

ready with conditions

The approach (batch-collect UoW + outbox, not an interactive-tx mirror) is grounded and clear. Conditions are confined to implementation: confirm the drizzle-orm/d1 batch surface, and decide the collect mechanism (UoW-scoped wrapper vs an intrinsic repository collect mode).

## Execution Mode

tdd-required

Atomicity and rollback are the entire value of this change; the tests must drive and prove the behavior.

## Verification Mode

retained-required

The atomicity/rollback and cross-driver-handler tests must be retained - regression here silently breaks the outbox guarantee.

## Debug Mode

standard

## Review Request

Pre-implementation review of the batch-collect design (design.md D1-D2) and the grounded D1 batch finding: a human check that the collect-then-flush mechanism is sound and that the no-read-snapshot tradeoff is acceptable for the cosmic write pattern.

## Review Scope

- `design.md` D1 (batch-collect) and D2 (same port, weaker isolation).
- `design.md` D5 (grounded D1 batch API shape).
- The repository collect-path decision (wrapper vs intrinsic).

## Review Focus

- Confirm the collect-then-flush mechanism correctly makes aggregate save + outbox stage ride one atomic `batch()`.
- Confirm a failing statement aborts the whole batch (D1 atomicity).
- Confirm the cosmic `IUnitOfWork` port is honored (handler runs on Postgres and D1 unchanged).

## Review Status

not-requested

## Delegation Mode

subagent-eligible

The change is self-contained in the `zeroxsolutions` repo; an implementer subagent can build it from these artifacts, self-loading the repo rules and the publishable-lib skill at runtime.

## Parallelization Mode

serial-only

outbox -> collect path -> UoW -> tests is a dependency chain, and the package touches shared workspace config.

## Worktree Mode

worktree-required

Per `worktree-per-task`, runs on its own branch in a worktree in the `zeroxsolutions` repo (where `@zeroxsolutions/db` lives).

## Branch Finish Mode

finish-recommended

## Blocked By

- Confirm the drizzle-orm/d1 batch surface (`DrizzleD1Database.batch([...])` vs reaching the raw D1 binding) against installed types.
- Decide the collect mechanism: UoW-scoped collect wrapper (preferred) vs an intrinsic repository collect mode.

## Observed Failure

N/A (additive feature completion, not a bugfix).

## Validation Focus

plan.md must carry these forward; a later verification note records outcomes:

- Atomicity: aggregate save + outbox stage commit together in one `batch()`.
- Rollback: a failing statement in the batch aborts all writes (no aggregate row, no outbox row).
- Same port: a cosmic command handler (depending only on `IUnitOfWork`) runs unchanged on Postgres and D1.
- Outbox: `stage` rides the batch; `pullUnpublished`/`markPublished` behave as the relay expects.
- Documentation: the no-interactive-tx limitation and the optimistic-locking forward path are in the README and a code comment.

## Key Risks

- Collect-mode complexity (collector + collect-capable repository path) is more surface than Postgres's 22-line UoW; mitigated by TDD + a minimal collector.
- No read-snapshot inside `work`; load-then-write needs optimistic locking (documented forward path; not needed for AffiTrack v1 inserts/appends).
- drizzle-orm/d1 batch API may differ from assumption; verify against installed types, isolate to the UoW.
- Outbox relay pull/mark is not atomic across the pair on D1; consistent with the existing at-least-once + idempotent-consumer contract.

## Findings Summary

None yet (pre-implementation).

## Manual Adjustments

None.
