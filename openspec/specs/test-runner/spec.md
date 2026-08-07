# test-runner Specification

## Purpose
TBD - created by archiving change jest-to-vitest-and-typecheck-gate. Update Purpose after archive.
## Requirements
### Requirement: One test runner per workspace

Every project's `test` target SHALL run the same runner, and that runner MUST be the one the
consuming product already uses. Two runners mean every tooling decision is made twice and a
test-shaped answer in one repo does not transfer to the other.

#### Scenario: A project's test target

- **WHEN** any project's `test` target runs
- **THEN** it runs the workspace runner
- **AND** no project carries a configuration file for a different runner

### Requirement: Test tooling is scaffolded by its generator

A project's test configuration SHALL be produced by the runner's own configuration generator, never
hand-written or copied from a sibling. A hand-edited config is invisible to the graph and is
overwritten or fought by the next generator run.

#### Scenario: Adding the runner to a project

- **WHEN** a project is moved to the workspace runner
- **THEN** its configuration comes from the runner's configuration generator
- **AND** the run is previewed before it writes

### Requirement: A runner migration lands project by project

The migration SHALL move one project at a time, with all four gate targets green after each step. A
whole-workspace conversion in one step has no green state to fall back to, so a single failure leaves
every project un-runnable.

#### Scenario: A step that fails

- **WHEN** one project fails to move
- **THEN** the projects already moved are still green
- **AND** the workspace is still committable

### Requirement: A migration in flight records where it ends

While projects are split across two runners, the workspace SHALL record which projects have moved and
what closes the split. Without that record, an abandoned migration and a deliberate split are
indistinguishable, and the half that never moved becomes the steady state by default.

#### Scenario: Part-way through

- **WHEN** some projects have moved and others have not
- **THEN** a workspace document names which are which and what remains
- **AND** that record is removed once every project has moved

### Requirement: Behaviour is preserved across the move

The assertions a suite makes SHALL be unchanged by the migration. A spec that needs its assertions
edited to pass under the new runner MUST be reported as a finding rather than quietly rewritten,
because a changed assertion is a changed guarantee.

#### Scenario: The suite after the move

- **WHEN** every project has moved
- **THEN** the same number of assertions pass as before, per project
- **AND** no assertion has been weakened or deleted to achieve it

#### Scenario: A spec that will not pass unchanged

- **WHEN** a spec fails under the new runner for a reason other than its own defect
- **THEN** it is reported with the cause
- **AND** its assertions are not altered to make it pass

### Requirement: The runner does not constrain what can be tested

The chosen runner MUST NOT require a flag that breaks an already-passing suite in order to load a
test dependency. Where the previous runner imposed such a constraint, the tests it forced down to
weaker verification SHALL be raised back to execution.

#### Scenario: A dependency the old runner could not load

- **WHEN** a test needs a dependency the previous runner could only load behind a flag that broke
  another suite
- **THEN** it runs under the new runner with no such flag
- **AND** the suite that the flag would have broken still passes

