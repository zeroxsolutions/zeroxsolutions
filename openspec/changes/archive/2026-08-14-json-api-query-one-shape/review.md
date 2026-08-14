## Readiness Decision

ready with conditions

The approach is settled and every claim it rests on was measured against the built packages. Two
conditions attach, both recorded as open questions in design and neither blocking the first step:

1. Whether a sparse fieldset restricts relationship members as well as attributes must be checked
   against the serializer's actual behaviour before that requirement's scenarios are written.
2. What an include path means for a relationship that is not a database relation decides whether
   `db` raises or the consumer simply declares no such path.

Step 1 of the migration (the additive `jsonapi` work) does not depend on either.

## Execution Mode

tdd-required

Every defect this pair has produced was invisible in the declaration and visible only in a real
request: the dropped coercion, the unrepresentable `undefined` branch, the page cap that disagreed
with the repository. A test written after the fact would have passed against each of them. The red
must be observed for its own reason before the fix, and where a test covers existing behaviour the
red must be manufactured by reintroducing the defect.

Two traps already hit in this area, to avoid repeating:

- An assertion whose two sides both read the same constant moves with it and can never fail. State
  the number in the test; read the constant in the source.
- An extraction that finds nothing passes every assertion over what it found. Name the members a
  guard covers, do not count them.

## Verification Mode

retained-required

`fields` and `include` are the two members with no execution today, so nothing currently reports
their absence. A retained test is the only thing that distinguishes "refuses correctly because
undeclared" from "accepts and silently ignores", and those two are indistinguishable from a green
suite.

## Debug Mode

standard

## Review Request

Not requested. The uncertainty here is not in the approach - it is in two behavioural details of
the existing serializer, which reading it will settle faster than a review round.

## Review Status

not-requested

## Delegation Mode

single-agent

The change is small in volume and dense in cross-package consequence; the cost is in getting four
type aliases and two renames exactly right across two published packages, not in parallel breadth.

## Blocked By

Nothing. Step 1 can start immediately.

## Validation Focus

- **The rename is complete.** After step 3, no `orderBy` or `filters` member survives in `db`'s
  exported surface, and no consumer-facing alias remains - an alias would preserve the two
  vocabularies with one of them merely discouraged.
- **The drift assertions are deleted only after the types are unified**, never before, and their
  deletion is accompanied by the type aliases that make them meaningless. Deleting them first
  removes the one detector guarding the step that most needs it.
- **`include` and `fields` are proved by document shape**, not by parse result: a response carrying
  `included` (present even when empty) and resource objects carrying no field outside the requested
  set. A test asserting only that the parser returned them proves nothing new.
- **The undeclared case still refuses.** An endpoint declaring neither must still answer `400`,
  unchanged, after both are implemented.
- **The published break is stated in the release**, per member, so a consumer upgrades deliberately.

## Key Risks

- **Step 3 is a breaking release of a consumed package.** Mitigated by isolating it: that release
  carries the rename and the removal and nothing else, so a consumer reading the changelog sees
  exactly what moved.
- **`include` execution is the only genuinely new logic**, and its failure mode is a wrong read
  rather than a refused request - quieter than everything else in this change.
- **`db` gains a runtime dependency on `jsonapi`.** Accepted; the third-package escape is recorded
  in design and nothing here forecloses it.
- **Deleting a real detector.** The structural-agreement assertions do work today. They are removed
  because the thing they compare will no longer exist in two copies - but the ordering in the
  migration plan is what makes that safe, and reordering those two steps quietly removes the guard
  from the step it exists for.
