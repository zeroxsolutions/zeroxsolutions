# jsonapi-query Specification

## Purpose
TBD - created by archiving change json-api-query-surface. Update Purpose after archive.
## Requirements
### Requirement: One bound entry point for a list query

An endpoint SHALL declare what it permits once, and parse each request through the parser that
declaration returns. The parser MUST accept the flat query-string map the platform provides and
return a query object ready for a repository finder, so no caller assembles one from separate parse
calls.

#### Scenario: The declaration is made once and reused per request

- **WHEN** an endpoint declares its permitted sort fields, filterable fields, sparse-fieldset types,
  relationship paths and page cap, and then parses a request
- **THEN** the parse yields the page window, sort clauses, filter tree, requested fields and includes
  in a single object
- **AND** everything derivable from the declaration is resolved when the declaration is made, not per
  request

### Requirement: An omitted permit-list permits nothing

Every list in the declaration SHALL be a permit-list. A list that is not declared MUST permit no value
at all, so a field, type or relationship that becomes available later is refused until it is listed.

#### Scenario: A declaration with no lists refuses every addressable value

- **WHEN** a request carries a `sort`, a `filter`, a `fields[TYPE]` or an `include` against an
  endpoint that declared none of them
- **THEN** each is refused with `400`
- **AND** the refusal names the query parameter it came from

#### Scenario: A page window needs no permit-list

- **WHEN** the same request carries a page window
- **THEN** the window is resolved and clamped to the endpoint's cap

### Requirement: Refusal before execution

A value outside the permit-list MUST be refused before any code that would execute it runs, and MUST
NOT be silently ignored or narrowed. A request that cannot be honoured as asked SHALL fail.

#### Scenario: A sort on an undeclared field

- **WHEN** a request sorts by a field the endpoint did not declare sortable
- **THEN** it is refused with `400`

#### Scenario: An operator the field does not permit

- **WHEN** a request filters a declared field with an operator that field did not declare
- **THEN** it is refused with `400`
- **AND** a different operator on the same field, one that was declared, is accepted

#### Scenario: A relationship path

- **WHEN** a request filters on a path naming a relationship
- **THEN** it is refused unless that exact path was declared

### Requirement: Unrecognised query parameters are refused

A query parameter the endpoint cannot process MUST be refused with `400` rather than ignored, because
an ignored parameter answers a different question from the one asked. A parameter whose name is not
one this specification defines, and does not come from a declared custom family whose base name
carries a character outside `a-z`, cannot be processed.

#### Scenario: A parameter outside the specification

- **WHEN** a request carries a parameter that is neither a specification-defined name nor a member of
  a declared custom family
- **THEN** it is refused with `400`

#### Scenario: A mistyped reserved parameter

- **WHEN** a request carries a near-miss of a reserved name
- **THEN** it is refused rather than treated as absent

### Requirement: Sparse fieldsets follow the wire standard

`fields[TYPE]` names the fields to return for that type. An empty value SHALL request no fields of
that type, and MUST stay distinct from the type not being mentioned at all.

#### Scenario: An empty fieldset requests nothing

- **WHEN** a request carries `fields[TYPE]` with an empty value for a declared type
- **THEN** the parsed result records that type with no field names
- **AND** it is distinguishable from a request that did not mention the type

#### Scenario: A field the type does not publish

- **WHEN** a request names a field outside the type's declared fields
- **THEN** it is refused with `400`

### Requirement: Filters form a tree

A filter SHALL be a tree of conditions joined by conjunction groups, so alternatives are expressible.
Conditions carry a label, and a condition joins a group by naming it. A condition that names no group
MUST belong to an implicit root group whose conjunction is `and`.

#### Scenario: Alternatives within a conjunction

- **WHEN** a request declares two conditions that both name a group whose conjunction is `or`, and a
  third condition that names no group
- **THEN** the parsed filter is the two alternatives as one group, joined to the third condition by
  the implicit root conjunction

#### Scenario: Two conditions on one field

- **WHEN** a request declares two labelled conditions on the same field
- **THEN** both survive parsing as separate conditions

#### Scenario: A conjunction the endpoint did not declare

- **WHEN** a group names a conjunction the endpoint did not declare
- **THEN** it is refused with `400`

### Requirement: Bounded filter trees

A filter tree MUST be bounded in depth and in node count, because an unbounded tree is work an
unauthenticated caller can ask for.

#### Scenario: A tree past the declared bound

- **WHEN** a request declares a filter tree deeper, or larger, than the endpoint declared
- **THEN** it is refused with `400`

### Requirement: Values arrive typed

Query-string values are text. A parsed condition SHALL carry the value in the type its field was
declared to hold, so a comparison is never made between a number and its text.

#### Scenario: A numeric field compared against a numeric value

- **WHEN** a request filters a field declared numeric against a value written in the query string
- **THEN** the parsed condition carries a number

#### Scenario: A value the declared type cannot hold

- **WHEN** the value cannot be read as the declared type
- **THEN** it is refused with `400`

### Requirement: The wire form round-trips

A query object SHALL be renderable back into the flat parameter map a caller must send, and parsing
that map MUST yield the object it was rendered from - so a service-to-service caller composes a query
as data rather than as a string.

#### Scenario: Render then parse

- **WHEN** a query object carrying a page window, sort clauses and a filter tree is rendered to the
  flat map and that map is parsed by the same declaration
- **THEN** the result equals the original object

