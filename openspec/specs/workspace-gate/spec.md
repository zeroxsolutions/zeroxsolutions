# workspace-gate Specification

## Purpose
TBD - created by archiving change jest-to-vitest-and-typecheck-gate. Update Purpose after archive.
## Requirements
### Requirement: The gate runs four targets

The pre-commit gate SHALL run `lint`, `typecheck`, `build` and `test`, and MUST fail the commit when
any project fails any of them. Three targets leave a hole no reader can see: the lib build excludes
spec files and a per-file transpiler strips their types without checking them.

#### Scenario: A type error in a spec file

- **WHEN** a spec file carries a type error and a commit is attempted
- **THEN** the gate refuses the commit
- **AND** it names the offending file and line

#### Scenario: A green tree commits

- **WHEN** all four targets pass
- **THEN** the commit proceeds

### Requirement: Every spec file is type-checked by something

Each project SHALL have a `typecheck` target whose program includes that project's spec files. Where
a graph plugin declines to infer one, the project MUST declare it by hand rather than be counted as
satisfying the gate.

#### Scenario: A project whose plugin infers no typecheck target

- **WHEN** a project has no inferred `typecheck` target
- **THEN** one is declared by hand, carrying a note of what refused it
- **AND** the project is not treated as covered by the other three targets

### Requirement: The gate is proven by failing

The gate's fourth target MUST be shown refusing a commit before it is trusted. A target that has
never rejected anything is indistinguishable from one that is misconfigured.

#### Scenario: Reintroducing a fixed error

- **WHEN** one of the type errors this change fixes is put back and a commit is attempted
- **THEN** the commit is refused
- **AND** removing the error again lets the commit proceed

### Requirement: A missing type declaration is resolved by decision, not by suppression

Where a typecheck error comes from an absent type declaration rather than a code defect, the version
that supplies it SHALL be chosen deliberately and recorded. It MUST NOT be silenced with a blanket
`any`, a `@ts-ignore`, or a bare dependency bump made to clear the error.

#### Scenario: A built-in module the declared types predate

- **WHEN** a spec imports a runtime module the workspace's declared type package does not describe
- **THEN** the type package version is raised deliberately, with the reason recorded
- **AND** no suppression comment is added in its place

### Requirement: The gate does not change what CI invokes

Targets SHALL keep their names across this change, so CI continues to invoke them unchanged. A gate
change that also renames targets makes a CI failure ambiguous between the two.

#### Scenario: CI after the change

- **WHEN** the workflow runs after the gate and runner change
- **THEN** it invokes the same target names it did before
- **AND** no workflow file needs editing for the change to land

