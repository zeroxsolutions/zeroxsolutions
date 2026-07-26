## Readiness Decision

ready with conditions

The scope, specs, and design are coherent and grounded. Conditions are confined to the implementation surface (a Clerk accessor to confirm, the Firebase org convention to pick, and the cross-repo build location) - none block starting.

## Execution Mode

tdd-preferred

The specs are behavioral and the crux is token-verification correctness, so adapter tests should be written alongside (or before) implementation.

## Verification Mode

retained-recommended

Adapter and binding tests must be retained: provider token handling and the 401/403 mapping are exactly the kind of logic that regresses silently.

## Debug Mode

standard

## Review Request

Pre-implementation review of two load-bearing decisions: (1) the subpath + optional-peer package structure, and (2) the grounded Clerk/Firebase API mapping in `design.md` (D4). Provider API shapes drift, so a human check of the recorded shapes against the installed SDKs is valuable before implementation inherits them.

## Review Scope

- `design.md` D1 (subpath exports) and D3 (optional peers).
- `design.md` D4 (Clerk `authenticateRequest` + `has()`; Firebase `verifyIdToken` + custom claims).
- Core agnosticism guarantee (specs/identity-core).

## Review Focus

- Confirm the Clerk path from `authenticateRequest(request)` to the `Auth` object exposing `has()` (the `toAuth()` accessor) against installed `@clerk/backend` types.
- Confirm optional peers truly prevent a single-provider consumer from resolving the other SDK.
- Confirm core has zero provider/framework imports (enforced, not just intended).

## Review Status

not-requested

## Delegation Mode

subagent-eligible

The lib is self-contained; an implementer subagent can build it from these artifacts. The implementing harness must self-load the `zeroxsolutions` repo's rules and the publishable-lib skill at runtime.

## Parallelization Mode

serial-only

Core -> adapters -> binding is a dependency chain; scaffolding a new package also touches shared workspace config and must be serialized per `worktree-per-task`.

## Worktree Mode

worktree-required

Per `worktree-per-task`, this work runs on its own branch in a worktree - in the `zeroxsolutions` repo (where house libs live), not in `affitrack`.

## Branch Finish Mode

finish-recommended

## Blocked By

- Implementation must occur in the `zeroxsolutions` repo: `affitrack` has no such package and is not where house libs live. The change is planned here but the code PR lands there.
- Confirm the Clerk `authenticateRequest` -> `Auth` accessor (`toAuth()`) against the installed `@clerk/backend` types before finalizing `./clerk`.

## Observed Failure

N/A (additive new library, not a bugfix).

## Validation Focus

plan.md must carry these forward; a later verification note should record their outcomes:

- Core zero-import boundary: an eslint rule (or test) fails if `src/core` imports `@clerk/backend`, `firebase-admin`, `hono`, or `next`.
- Clerk adapter: valid session JWT -> `Principal` with `id`, `orgId`, roles/permissions from `org_*` claims; invalid/expired -> defined `Unauthenticated` outcome (binding -> 401).
- Firebase adapter: valid ID token with custom claims -> `Principal`; valid token with no claims -> empty roles/permissions (not an error); invalid -> 401.
- Optional peers: a Clerk-only install does not resolve `firebase-admin` (assert via `pnpm why` / lockfile inspection).
- Provider swap: switching Clerk <-> Firebase changes only the adapter import and injected instance; core types and a sample handler are unchanged.
- Hono binding: missing permission -> 403; present -> continues; resolved `Principal` on context.

## Key Risks

- Clerk `authenticateRequest` result -> `Auth` accessor shape (`toAuth()`) must be confirmed against installed types; the port isolates the blast radius to `./clerk`.
- Firebase org representation is not first-class - custom claim key vs `firebase.tenant`/`TenantAwareAuth` must be agreed; affects default adapter mapping.
- Networkless Clerk verification (`jwtKey`) may lag session revocation; acceptable for the hot path, but document it.
- Optional-peer install ergonomics: a consumer that forgets its chosen SDK hits a runtime import error; mitigated by adapter README.
- Cross-repo coordination: planning here, code in `zeroxsolutions` - the two must stay in sync through `catalog:`.

## Findings Summary

None yet (pre-implementation).

## Manual Adjustments

None.
