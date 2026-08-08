## Why

`jsonapi-query` already requires its parser to return "a query object ready for a repository
finder". It does not. Two things stand between the parsed object and the finder, and both were
measured against the built packages rather than read from the source:

**The two packages declare one vocabulary twice.** `SortField` and `OrderByValue` are the same
two fields; `FilterTreeGroup<Leaf>` and `FilterGroup` are the same two fields; `FilterTree<Leaf>`
and `FilterNode` are the same union. `jsonapi` made its tree generic in its leaf precisely so an
executor could supply the vocabulary - and `db` re-declared the tree instead. The duplication is
recorded and defended in `db`'s own spec file ("they agree by structure alone"), guarded by two
type-only assignments and a type-only devDependency. Nothing else connects them. The visible cost
is that the parsed object cannot be handed to a finder: `sort` must be renamed to `orderBy` and
`filter` to `filters` at every call site, and a rename is what a caller writes by hand and gets
wrong silently.

**Two of the six members reach nothing.** `limit`, `offset`, `sort` and `filter` execute.
`fields` and `include` are parsed, permit-listed, and rendered back to the wire - and then no code
consumes them. `db` exposes no column selection at all, and nothing converts an include path list
into a relational fetch. The serializer's own comment says sparse fieldsets "are applied per
request downstream"; there is no downstream.

Today that is invisible because an omitted permit-list refuses both with `400`, which is what the
wire standard requires of a server that does not support them. The defect is latent, not active:
the first endpoint to DECLARE `include` or `fields` gets a `200` whose document omits the required
`included` key and carries every attribute the client asked to exclude. No error, no log - the
same shape as every other defect this pair has produced, where the declaration reads correctly and
only a real request is wrong.

Both packages are published and consumed, so the vocabulary split is copied into every consumer
that adopts them.

## What Changes

**One vocabulary, declared once.** `db` stops re-declaring the query shape and consumes
`jsonapi`'s types. The wire package owns the names; the persistence package executes them under
those names, so a parsed query is passed to a finder unchanged.

**The second vocabulary is removed.** `db`'s `baseQuerySchema` is the older, flat query object
that predates the parser. Keeping it leaves two ways to state one query, which is what produced
the rename in the first place.

**The escape hatch is removed.** `customFamilies` let an endpoint permit a parameter the wire
standard does not define. Nothing uses it, and the one case that wanted it - a read scope the
caller's role already fixes - turned out not to be a query parameter at all. An option that exists
for no current caller is where the next mis-modelled parameter lands.

**The two dead members are connected.** `include` reaches a relational fetch and produces the
compound document the standard mandates; `fields` restricts what the serializer emits. Neither is
left in the state where declaring it produces a silently non-conforming response.

## Success Criteria

- One declaration per concept across both packages: no type in `db` restates a type in `jsonapi`,
  and no assertion exists to detect drift between them, because there is nothing to drift.
- A parsed query object is accepted by a repository finder with no renaming and no field mapping
  at the call site.
- An endpoint that declares `include` returns a document carrying `included`, and one that
  declares `fields[TYPE]` returns resource objects of that type carrying no field outside the
  requested set - each proved by a test observed failing first.
- An endpoint that declares neither still refuses both with `400`, unchanged.
- No declaration can permit a parameter the wire standard does not define.
- Every gate target green in both packages, and the published surface's break stated in the
  release, not discovered by a consumer.

## Non-Goals

- **Adopting any of this in a consuming product.** The consumer refactor is its own change, in its
  own repository, after these packages are released.
- **Pushing sparse fieldsets down into SQL.** The standard constrains the document, not the read;
  a `columns` projection is an optimization and is not required for conformance.
- **Emitting OpenAPI parameter declarations from the query declaration.** A consumer still
  hand-declares its documented parameters. This is a real gap of the same class - one source,
  two outputs - and it is the next change, not this one.
- **Changing how a caller's scope or role reaches a service.** That is a consumer's composition
  concern and belongs to no library here.

## Capabilities

### New Capabilities

None. Both affected capabilities already exist.

### Modified Capabilities

- `jsonapi-query`: the parsed object's members must be executable by the finder that receives them
  rather than only parsed; sparse fieldsets must restrict the emitted document; a declared include
  path must produce a compound document; no declaration may permit a parameter outside the families
  the wire standard defines.
- `db-query`: the persistence query vocabulary is the wire package's vocabulary rather than a
  structurally-identical copy, addressed by the wire package's names; the older flat query object
  is removed; an include path list reaches a relational fetch.

## Impact

- `packages/jsonapi` - the query module, the serializer, and the document assembly.
- `packages/db` - the query utilities, both dialect repositories' find options, and the removal of
  `baseQuerySchema`. `@zeroxsolutions/jsonapi` moves from a devDependency to a dependency, so
  `db` gains a runtime dependency it did not have. The alternative directions were weighed in
  design; this one is acyclic and matches the generic seam `jsonapi` already exposes.
- Both packages are published: this is a breaking change to `db`'s exported query surface (two
  renamed members, one removed schema, three types now aliases) and an additive one to `jsonapi`.
