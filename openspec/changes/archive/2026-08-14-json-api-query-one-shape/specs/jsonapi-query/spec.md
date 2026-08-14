## MODIFIED Requirements

### Requirement: One bound entry point for a list query

An endpoint SHALL declare what it permits once, and parse each request through the parser that
declaration returns. The parser MUST accept the flat query-string map the platform provides and
return a query object ready for a repository finder, so no caller assembles one from separate parse
calls.

Ready for a finder means the finder accepts the object as parsed. The object's members MUST carry
the names the executing toolkit reads them by, so that handing a parsed query to a finder requires
no renaming and no field mapping at the call site. A rename written by hand at each call site is
the failure this forbids: it type-checks when it is right and when it is wrong.

#### Scenario: The declaration is made once and reused per request

- **WHEN** an endpoint declares its permitted sort fields, filterable fields, sparse-fieldset types,
  relationship paths and page cap, and then parses a request
- **THEN** the parse yields the page window, sort clauses, filter tree, requested fields and includes
  in a single object
- **AND** everything derivable from the declaration is resolved when the declaration is made, not per
  request

#### Scenario: The parsed object is passed to a finder unchanged

- **WHEN** a parsed query object is handed to a repository finder
- **THEN** the finder reads its page window, sort clauses and filter tree under the member names the
  parse produced
- **AND** no member is renamed, copied, or re-shaped between the two

### Requirement: Unrecognised query parameters are refused

A query parameter the endpoint cannot process MUST be refused with `400` rather than ignored, because
an ignored parameter answers a different question from the one asked. This package processes the
parameter families the wire standard defines and no others, so any other name cannot be processed.

The standard permits an implementation to accept custom families. This package does not, and the
absence is the point: every custom parameter this codebase has wanted turned out to be a value the
server already determined - a read scope the caller's role fixes, addressed by the endpoint rather
than asked for. An escape hatch is where those land, so there is none, and a sixth parameter has to
be argued for as a spec family or expressed some other way.

#### Scenario: A parameter outside the specification

- **WHEN** a request carries a parameter that is not a specification-defined family
- **THEN** it is refused with `400`

#### Scenario: A mistyped reserved parameter

- **WHEN** a request carries a near-miss of a reserved name
- **THEN** it is refused rather than treated as absent

#### Scenario: No declaration can permit one

- **WHEN** an endpoint is declared
- **THEN** its declaration offers no way to accept a parameter outside the specification-defined
  families

## ADDED Requirements

### Requirement: A requested fieldset restricts the emitted document

A sparse fieldset SHALL restrict what the response carries, not only what the parse records. When a
request names a restricted set of fields for a resource type, a resource object of that type in the
response MUST carry no field outside that set.

Parsing a fieldset and emitting every field regardless is worse than refusing the parameter: the
response reports success while carrying exactly the data the caller asked to be spared.

"A resource object of that type" covers the ones under `included` as well as the primary data. A
related resource is emitted by its own serializer, so the restriction reaches it only where that
serializer is built from the same parsed query - a composition obligation on whoever assembles the
document, which the primary type's serializer cannot discharge on its behalf.

#### Scenario: A restricted fieldset is honoured

- **WHEN** a request names a subset of a declared type's fields and the endpoint serializes matching
  rows
- **THEN** each resource object of that type carries only the named fields
- **AND** a field the type publishes but the request omitted is absent

#### Scenario: An empty fieldset

- **WHEN** a request names a declared type with an empty field list
- **THEN** resource objects of that type carry no fields at all
- **AND** the resource objects themselves are still present

#### Scenario: A type the request did not mention

- **WHEN** a response carries a type the request named no fieldset for
- **THEN** that type's resource objects are unrestricted

#### Scenario: A fieldset covers relationships, not only attributes

- **WHEN** a request names a fieldset that omits a relationship the endpoint publishes
- **THEN** that relationship is absent from the resource object
- **AND** a relationship the fieldset does name is present

#### Scenario: A fieldset restricts a resource under `included`

- **WHEN** a request restricts the fields of a type that appears in the compound document's
  `included` member
- **THEN** those included resource objects carry only the named fields
- **AND** a field that type publishes but the request omitted is absent from them

### Requirement: A declared include path produces a compound document

An endpoint that declares a relationship path SHALL, when a request asks for it, return a compound
document: the related resources appear under the document's `included` member, and that member is
present even when the relationship holds nothing.

An endpoint that declares no path continues to refuse every include with `400`. Both are conformant;
what is not conformant is accepting an include and answering as though it had not been asked.

#### Scenario: A declared path is requested

- **WHEN** a request includes a relationship path the endpoint declared
- **THEN** the response carries the related resources under `included`

#### Scenario: A declared path that resolves to nothing

- **WHEN** the requested relationship holds no related resource
- **THEN** the response still carries `included`, holding no entries

#### Scenario: An undeclared path

- **WHEN** a request includes a path the endpoint did not declare
- **THEN** it is refused with `400` and nothing is fetched
