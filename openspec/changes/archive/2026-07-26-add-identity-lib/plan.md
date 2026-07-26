## Scope

Build the `@zeroxsolutions/identity` house lib (core + `./clerk` + `./firebase` + `./hono`) in the `zeroxsolutions` repo. This plan covers the full v1; AffiTrack runtime adoption is a separate change.

## Covers

Task IDs: `1.1`-`1.4`, `2.1`-`2.4`, `3.1`-`3.3`, `4.1`-`4.3`, `5.1`-`5.2`, `7.1`-`7.4` (docs), `8.1`-`8.4` (validation).

Validation Focus items carried into execution: `VF-core-zero-imports`, `VF-clerk-claims`, `VF-firebase-claims`, `VF-optional-peers`, `VF-provider-swap`, `VF-hono-401-403`.

## Plan Type

full

Cross-repo (two repos), a new publishable package, provider-API grounding risk, and validation-intensive (token handling + boundary enforcement) - all justify a full plan.

## Execution Strategy

tdd-preferred

Write the behavioral test (token mapping, 401/403, zero-import boundary) before or alongside each adapter/binding implementation.

## Ordered Steps

1. **Scaffold the package** (`1.1`-`1.4`): worktree + `feat/identity-lib` in `zeroxsolutions`; generate `@zeroxsolutions/identity`; set the curated `exports` map with `types` first; declare optional peers; add to `catalog:` and Nx Release.
2. **Red - core boundary** (`2.2`): add the eslint rule failing if `src/core` imports any provider/framework; confirm it fails on a deliberately bad import, then remove the bad import.
3. **Implement core** (`2.1`, `2.3`): `IIdentityProvider`, types, `Unauthenticated` outcome; export from `.` with no `export *`.
4. **Core tests** (`2.4`): type contracts and `Unauthenticated` -> 401 mapping.
5. **Confirm Clerk accessor** (`3.1`): verify `authenticateRequest` -> `toAuth()` against installed `@clerk/backend` types; record in a comment.
6. **Red - Clerk tests** (`3.3`): valid session -> `Principal` with `org_*` claims; invalid -> `Unauthenticated`; `has()` allow/deny.
7. **Implement Clerk adapter** (`3.2`): `createClerkClient({ secretKey, publishableKey, jwtKey })` per invocation, `authenticate`, `authorize` via `has()`.
8. **Decide Firebase org convention** (`4.1`): pick custom-claim `orgId` vs `firebase.tenant`/`TenantAwareAuth`; document default.
9. **Red - Firebase tests** (`4.3`): valid+claims, valid+no-claims (empty roles), invalid -> `Unauthenticated`.
10. **Implement Firebase adapter** (`4.2`): bearer from `Authorization`, `verifyIdToken`, map claims.
11. **Red - Hono binding tests** (`5.2`): Principal on context; missing perm -> 403; present -> continue; invalid -> 401.
12. **Implement Hono binding** (`5.1`): `identityMiddleware(provider)`, `requirePermission`/`requireRole` guards.
13. **Documentation** (`7.1`-`7.4`): package README, Clerk/Firebase adapter docs, Hono binding doc; `README.md` in `files`.
14. **Final validation** (`8.1`-`8.4`): repo gate green; boundary grep; optional-peer lockfile check; README-in-files check.

## Validation Per Step

1. `nx show projects @zeroxsolutions/identity` resolves; `exports` map + `peerDependenciesMeta` present in `package.json`.
2. Eslint fails on a forbidden import in `src/core`; passes once removed.
3. `nx build @zeroxsolutions/identity` emits `dist/index.{js,d.ts}` with the core surface.
4. Core unit tests green.
5. The confirmed `toAuth()` accessor is cited in-code from the installed types.
6. Clerk tests fail red against a stub before implementation.
7. Clerk tests green; no network call in the `jwtKey` path.
8. Org convention documented in the adapter README.
9. Firebase tests fail red before implementation.
10. Firebase tests green; empty-claims case returns empty (not error).
11. Binding tests fail red before implementation.
12. Binding tests green; no Hono type in core/provider.
13. README + adapter/binding docs present; `README.md` listed in `files`.
14. `nx lint build test @zeroxsolutions/identity` green; `pnpm why firebase-admin` empty for a Clerk-only consumer; README-in-files check passes.

## Files / Owners

`zeroxsolutions` repo:
- `packages/identity/package.json` (exports, optional peers, catalog)
- `packages/identity/project.json` (nx targets)
- `packages/identity/src/index.ts` (`.` entry)
- `packages/identity/src/core/*` (port + types)
- `packages/identity/src/providers/clerk.ts`
- `packages/identity/src/providers/firebase.ts`
- `packages/identity/src/bindings/hono.ts`
- `packages/identity/eslint` boundary rule
- `packages/identity/README.md` (purpose, install-only-what-you-need, usage, provider swap)
- `packages/identity/docs/clerk.md`, `packages/identity/docs/firebase.md`, `packages/identity/docs/hono.md` (adapter/binding docs, or sections in the README)
- `packages/identity/tests/*`

Owner: implementer subagent for the lib (in `zeroxsolutions`); main agent pins the released lib in consumers' `catalog:`.
## Completion Checkpoint

Every spec scenario passes; core has zero provider/framework imports (enforced + grepped); Clerk and Firebase adapters verify tokens and map to `Principal`; Hono binding resolves and returns 401/403 correctly; optional peers keep a single-provider consumer clean; the repo gate is green; open questions are resolved or explicitly deferred with a note.

## Completion Verification

Verification Mode is `retained-recommended`, so retained evidence must exist before claiming complete:
- Adapter + binding test output (Clerk, Firebase, Hono) retained in the `zeroxsolutions` repo.
- Boundary grep over `src/core` showing no provider/framework imports.
- `pnpm why firebase-admin` (and the symmetric `pnpm why @clerk/backend`) output for a single-provider consumer.
- `nx lint build test` output for the lib.
- README + adapter/binding docs present; `README.md` listed in `files`.

## Delegation Units

- **Unit A - library build + docs** (`zeroxsolutions` repo): owns the whole `packages/identity` tree including docs; writes back by checking off `tasks.md` items `1.*`-`5.*`, `7.*` (docs), and `8.1`-`8.4`, recording verification evidence.

## Worktree Units

- Unit A runs in a worktree on `feat/identity-lib` in the `zeroxsolutions` repo.

## Isolation Reason

Unit A scaffolds a new package and edits shared workspace config (`catalog:`, lockfile) - it must be serialized on its own worktree per `worktree-per-task`.

## Integration Owner

Main agent: pins the released lib in each consuming product's `catalog:` once Unit A publishes, and reconciles task/order changes back into `tasks.md`.

## Finish Checklist

- [ ] `@zeroxsolutions/identity` builds, lints, tests green in `zeroxsolutions`.
- [ ] Core zero-import boundary enforced and verified.
- [ ] Clerk + Firebase adapters + Hono binding tests retained and green.
- [ ] Optional peers verified (single-provider consumer clean).
- [ ] Package README + adapter/binding docs written; `README.md` in `files`.
- [ ] Open questions (`./next`, Clerk `toAuth()`, Firebase org convention) dispositioned.

## Delivery Handoff

Residual risks for the follow-on `adopt-identity` change (and the broader refactor wave): confirm the chosen Firebase org convention matches each Firebase-based product; decide `./next` binding timing; and note that Clerk networkless (`jwtKey`) verification may lag revocation - products needing live revocation should layer it. The lib is additive, so rollback is clean.

## Execution Notes

<!-- apply-time writeback may append here without overwriting Manual Adjustments -->

## Manual Adjustments

None.
