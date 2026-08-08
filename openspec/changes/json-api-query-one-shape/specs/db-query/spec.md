## ADDED Requirements

### Requirement: The query vocabulary is declared once, by the wire package

The persistence toolkit SHALL NOT declare a query type the wire package already declares. The
filter tree, its groups, and a sort clause come from the wire package; this toolkit supplies only
the leaf its operators define, which is the seam that package leaves open for an executor.

Two structurally identical declarations agreeing today is not one vocabulary. It is two, plus an
assertion to notice when they stop agreeing - and that assertion reports drift after it has been
written, never prevents it.

#### Scenario: A tree the wire package parsed is executed directly

- **WHEN** the wire package parses a filter tree and the result is handed to this toolkit
- **THEN** it is executed as it stands
- **AND** no conversion, copy, or structural assertion sits between the two

#### Scenario: The wire package's tree gains a member

- **WHEN** the wire package's tree type changes
- **THEN** this toolkit's callers see the change at typecheck
- **AND** no second declaration continues to describe the old shape

### Requirement: One query object, addressed by the wire package's names

There SHALL be exactly one shape describing a list query. A finder's page window, sort clauses and
filter tree MUST be named as the parsed query names them, and this toolkit MUST NOT publish a
second query object stating the same four things under other names.

A second object does not merely duplicate: it makes every call site choose between two vocabularies
and hand-write the mapping between them.

#### Scenario: A parsed query reaches a finder

- **WHEN** a parsed query object is passed to a paginated finder
- **THEN** its page window, sort clauses and filter tree are read under the names they arrived with

#### Scenario: No alternative query object is published

- **WHEN** a consumer looks for the shape describing a list query
- **THEN** one exists
- **AND** no second, differently-named object describes the same query

### Requirement: An include path list reaches a relational fetch

A list of relationship paths, as the wire states them, SHALL be executable by this toolkit: it
resolves them against the schema it holds and fetches the related rows. Only this toolkit knows the
relational schema, so the translation from a flat path list into a relational fetch belongs here
and not in the wire package or in a consumer.

#### Scenario: A single-segment path

- **WHEN** a finder is given a relationship path naming one relation
- **THEN** the related rows are fetched with the matching rows

#### Scenario: A nested path

- **WHEN** a path names a relation reached through another relation
- **THEN** the nesting is preserved in what is fetched

#### Scenario: A path the schema cannot resolve

- **WHEN** a path names a relation the schema does not hold
- **THEN** the query fails naming the path
- **AND** rows are not returned as though the path had been fetched
