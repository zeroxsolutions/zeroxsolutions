# db-query Specification

## Purpose
TBD - created by archiving change json-api-query-surface. Update Purpose after archive.
## Requirements
### Requirement: A filter is a tree

The persistence query vocabulary SHALL carry filters as a tree: a node is either a condition on a
field or a group joining child nodes by a conjunction. A list of conditions with no group MUST remain
valid and MUST be joined conjunctively, so the simple case stays simple.

#### Scenario: Conditions with no group

- **WHEN** a query carries only conditions
- **THEN** every condition must hold for a row to match

#### Scenario: A group of alternatives

- **WHEN** a query carries a group whose conjunction is `or`, beside a further condition
- **THEN** a row matches when the further condition holds and at least one member of the group holds

#### Scenario: A group within a group

- **WHEN** a group's children include another group
- **THEN** the nesting is preserved in the condition that reaches the database

### Requirement: The operator set covers the deployed convention

The operator vocabulary SHALL be complete with respect to the filtering convention this wire follows,
so no operator a caller can legitimately express is missing.

#### Scenario: Exclusion of a range

- **WHEN** a query excludes a range on a field
- **THEN** the vocabulary expresses it, and rows inside the range do not match

### Requirement: Text matching works on every supported dialect

A text-matching condition SHALL execute on each database this toolkit targets. Case-insensitivity
MUST be obtained by whatever the dialect provides rather than by an operator only one of them has.

#### Scenario: Text matching on SQLite

- **WHEN** a substring, prefix or suffix condition runs against a SQLite-backed database
- **THEN** it executes and matches case-insensitively for ASCII text

#### Scenario: Text matching on Postgres

- **WHEN** the same condition is built against a Postgres table
- **THEN** the emitted SQL carries the case-insensitive operator that dialect provides
- **AND** the caller's value rides as a bound parameter, not as inlined text

### Requirement: Pattern metacharacters in a value are literal

A value supplied by a caller SHALL be matched literally. A metacharacter of the underlying matching
syntax MUST carry no special meaning when it appears in the value.

#### Scenario: A value made only of a wildcard

- **WHEN** a substring condition's value is the pattern's own wildcard character
- **THEN** only rows containing that character literally match, not every row

### Requirement: An inapplicable filter or sort fails the query

A condition or a sort clause naming a field the query cannot resolve MUST raise rather than be
skipped. A skipped condition widens the result and a skipped sort clause reorders it, both silently -
each is the opposite of what the caller asked for and neither reports anything.

#### Scenario: A field the table does not hold

- **WHEN** a query carries a condition on a field that cannot be resolved
- **THEN** the query fails with an error naming the field
- **AND** no result is returned as though the condition had been applied

#### Scenario: A sort on a field the table does not hold

- **WHEN** a query sorts by a field that cannot be resolved
- **THEN** the query fails with an error naming the field
- **AND** rows are not returned in an arbitrary order instead

### Requirement: Condition building takes a query context

Conditions SHALL be built from a context describing what the query may reach, not from a single
table, so that reaching further later changes what is declared rather than the shape of the call.

#### Scenario: Widening what a query may reach

- **WHEN** a query is later permitted to resolve a field through a relationship
- **THEN** the change is to what the context declares
- **AND** callers that resolve only direct fields are unaffected

### Requirement: The field whitelist governs filter and sort

A listable entity SHALL declare which of its fields may be filtered and which may be sorted, keyed to
its row type so a renamed or removed field fails typecheck at the declaration. A query MUST be
asserted against that declaration before conditions are built.

#### Scenario: A hidden field

- **WHEN** a query filters or sorts by a field outside the entity's declaration
- **THEN** the assertion raises before any condition is built

### Requirement: No free-text search parameter

The shared query vocabulary SHALL carry no free-text search term. Searching MUST be expressed as a
condition on a named field, so the query states what is being searched.

#### Scenario: Searching a named field

- **WHEN** a caller searches text
- **THEN** it is expressed as a substring condition on the field to search

