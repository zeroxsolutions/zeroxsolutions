## Context

Two packages each hold half of a list query and never meet. `@zeroxsolutions/jsonapi`'s `lib/query/`
translates syntax and validates nothing; `@zeroxsolutions/db`'s `assertQueryableFields` validates but
only when a finder remembers to call it. `parse-query.ts`'s own docblock points the result straight at
"the existing repository finders" - the path with no whitelist on it.

The wire is also not the standard it is named after: `limit`, `offset`, `orderBy`, `filters`,
`search` where JSON:API reserves `page[...]`, `sort`, `filter[...]` - and `search` is a base name the
spec forbids, since a custom parameter's base name must carry a character outside `a-z`.

The surface has consumers, and they were counted rather than assumed. Inside `db`, both base
repositories (`base/d1/repository.ts`, `base/postgres/repository.ts`) take `orderBy?: OrderByValue[]`
and call `buildOrderBy`. Outside, AffiTrack's `packages/links` uses `baseQuerySchema`,
`buildFilterConditions`, `assertQueryableFields` and `QueryableFields`. What insulates AffiTrack is
the catalog: it pins `@zeroxsolutions/db` at `^1.5.0` from the registry, not a workspace link, so
nothing there moves until someone bumps that entry deliberately.

`db` is at `1.5.0` and `jsonapi` at `0.1.1` - so this is a major for one and a pre-1.0 break for the
other, not one uniform bump.

### Confirmed API shapes

Grounded against the installed artifacts, not from memory:

- **drizzle-orm 0.45.1** (`node_modules/.pnpm/drizzle-orm@0.45.1_.../sql/expressions/conditions.d.ts`)
  exports `and`, `or`, `not`, `between(col, min, max)`, `notBetween(col, min, max)`,
  `like(column, value)`, `notLike`, `ilike`, `notIlike`. **`like` takes exactly two arguments** - there
  is no `escape` parameter, so an `ESCAPE` clause has to be built with the `sql` template.
- `is(value, Class)` from `drizzle-orm/entity`, with `PgTable` and `SQLiteTable` both declared as
  classes, is the runtime dialect discriminator.
- **SQLite, measured on `node:sqlite` (2026-08-06):** `LIKE` is case-insensitive for ASCII with no
  operator help (`'%abc%'` matched both `abc` and `AbC`); `ESCAPE '\'` is supported and makes `%` and
  `_` literal; an unescaped `%` value matched 4 of 4 rows. `ilike` remains a Postgres-only keyword -
  SQLite answers `near "ilike": syntax error`.

## Goals / Non-Goals

**Goals:**

- One bound entry point per endpoint: declare the permit-list once, parse each request through it.
- A filter grammar that expresses `(a OR b) AND c` and can carry a relationship path the day one is
  permitted, without another breaking change.
- Text matching that runs on both dialects and treats a caller's `%` and `_` as characters.
- Refusal, not repair: anything unlisted or unprocessable is a `400` before execution.

**Non-Goals:**

- Relationship paths stay refused by every permit-list; only the grammar and the signature accept them.
- No cursor pagination, no `search`, no conjunction beyond `and` / `or`.
- No product adoption - AffiTrack consumes the released packages in its own change.

## Decisions

### The wire follows Drupal's JSON:API filter convention

The base spec reserves `filter` and defines nothing inside it, so a convention has to be borrowed
rather than invented. Drupal's JSON:API module is the only one with a large installed base, and its
long form is the only one of its three that expresses two conditions on one field - the middle form
keys the bracket by field path, so `filter[price][operator]` can only ever hold one condition.

```
?filter[cheap][condition][path]=price
&filter[cheap][condition][operator]=lt
&filter[cheap][condition][value]=100
&filter[cheap][condition][memberOf]=any
&filter[any][group][conjunction]=or
```

The shorthand `?filter[status]=active` stays as sugar for an `eq` condition in the root group.

**Operator tokens are the lowercase names `db` already uses** (`equals`, `notEquals`, `lt`, `gt`,
`contains`, `between`, `notBetween`, `isNull`, ...) rather than Drupal's `CONTAINS` / `IS NULL`. Two
vocabularies with a mapping table between them is a table that goes stale; one vocabulary cannot. The
shorthand `filter[field]=value` therefore means `equals`.

### Deep parsing is ours, in `jsonapi`

Hono's `c.req.query()` and `hc`'s `$get({ query })` both hand over a flat `Record<string, string>` -
`filter[cheap][condition][path]` arrives as one key. Nothing decomposes it, in either direction, so
the package owns both the parse and the render.

### The parser is bound at declaration, generic at the leaf

`defineJsonApiQuery(spec)` is called once at module scope and returns a parser; `parse(map)` runs per
request. Everything derivable from the declaration - the permitted sets, the coercion schemas - is
built when the declaration is made.

The leaf condition schema is **supplied by the caller** (`filterItem`), so `jsonapi` names no
operator and never depends on `db`. A Worker that serves documents but touches no database does not
pull drizzle in through the wire package.

**Ownership of the tree shape:** `jsonapi` exports the generic `FilterTree<Leaf>` it returns; `db`
declares the concrete `FilterNode = FilterValue | FilterGroup` its builder consumes. They are
structurally compatible and would drift silently, so `db` carries a **type-only devDependency** on
`jsonapi` and a type-level conformance assertion. Zero runtime coupling in either direction, and the
drift fails typecheck instead of failing a request.

Alternatives rejected: `jsonapi` importing `db` (pulls drizzle into every document-serving Worker);
`db` importing `jsonapi` at runtime (pulls document machinery into every service); no assertion at
all (the two shapes drift and nothing reports it).

### An omitted permit-list permits nothing

Every list in the declaration is a permit-list, and one that is absent permits no value. A column
added to a table later is refused until someone lists it, rather than exposed until someone hides it.
Filterability is declared **per field and per operator**, because permitting `eq` on a field is not
permitting `contains` on it.

Sorting is included in this. Sort order on a field the response never returns is an oracle: a caller
pages through it and reads the column one comparison at a time.

### `buildFilterConditions` takes a query context

```ts
buildFilterConditions({ table, filters })   // not (table, filters)
```

The positional signature is what makes a relationship path impossible to add without breaking every
caller. An options object is the whole win: a `relations` field added later is additive, and callers
resolving only direct fields are untouched.

That field is **not** shipped now. Dot-paths are refused at the permit-list, and a relationship filter
needs a correlated `EXISTS` or a join, neither of which a function returning a `WHERE` fragment can
emit. Declaring `relations` today would be an interface with no implementation behind it - the
extensibility comes from the object, not from a field nothing reads.

### Dialect and escaping

`is(table, PgTable)` selects `ilike`; everything else uses `like`, which SQLite already matches
case-insensitively for ASCII (measured above). The pattern is assembled with `%` and `_` escaped and
an explicit `ESCAPE` clause via the `sql` template, since drizzle's `like` has no escape argument.

**The two dialects are verified differently, and the asymmetry is forced.** SQLite runs for real in
the suite - `drizzle-orm/sqlite-proxy` driven by `node:sqlite`, no dependency and no flag. Postgres
cannot: the only in-process Postgres is PGlite, which dynamic-imports inside Jest's VM and so needs
`--experimental-vm-modules`, and that flag makes Jest treat `uuid@14` as a real ES Module, breaking
the `transformIgnorePatterns` workaround `jest.config.cts` already carries for it (`uuid@14` is ESM
with no CJS entry, so no `moduleNameMapper` can rescue it). Measured: with the flag,
`base/d1/unit-of-work.spec.ts` fails to load; without it, that suite passes and PGlite does not.

So Postgres is verified on the **emitted SQL and its bound parameters** via `.toSQL()`, which needs no
connection. What that still catches is the regression that actually threatens - this code, or drizzle,
emitting the wrong operator or dropping the escape clause. What it gives up is catching Postgres
itself changing semantics, which the spike above measured directly (2026-08-06: `LIKE` matched only
`turbo deluxe`, `ILIKE` matched `Turbo` too, an unescaped `%` matched all four rows). Re-run that
spike rather than trusting this paragraph if the question comes up again.

`between` keeps its open-ended form (`from` only -> `gte`, `to` only -> `lte`, both -> `between`);
`notBetween` requires both bounds, because an open-ended exclusion is just the opposite comparison.

### An unresolvable field throws

`if (!column) continue;` turns a filter that cannot be applied into a wider result set and reports
nothing. A permit-list makes this unreachable through the wire, which is exactly why it must throw:
the only way to reach it is a programming error, and silently widening is the worst answer to one.

### `search` is removed and `serializeQuery` moves

`search` is an illegal base name and hides which field it searched; a `contains` condition on a named
field says both. `serializeQuery` renders the wire, so it belongs with the parser in `jsonapi`, where
render and parse are one round-trip that a test can close. `db`'s query schema then validates decoded
objects and carries no JSON-string transforms.

## Risks / Trade-offs

- **`db` and `jsonapi` are coupled by a type-level assertion, not by the compiler.** A devDependency
  that only a type test uses is easy to remove as "unused". Mitigated by the assertion failing loudly;
  not mitigated against deletion.
- **Both packages break at once.** Accepted: nothing consumes the surface, and splitting the break in
  two releases would mean `buildFilterConditions` changes signature twice.
- **The permit-list is per endpoint, so it is per endpoint to forget.** A declaration with no lists
  refuses everything, which is the safe direction of forgetting - the failure is a `400`, not a leak.
- **Drupal's long form is verbose on the wire.** The shorthand covers the common case; verbosity only
  appears where a caller genuinely asked for alternatives.
- **Bounds are a guess until measured.** Depth and node caps have defaults, so an endpoint that never
  tunes them is still bounded.

## State Model

A request's query moves through one direction only, and every transition out is a `400`:

```
raw flat map
  -> name screening        unprocessable parameter        -> 400
  -> family decomposition  malformed brackets / member    -> 400
  -> permit-list check     unlisted field/op/type/path    -> 400
  -> coercion              value not readable as declared -> 400
  -> bound check           tree past depth or node cap    -> 400
  -> query object
```

Then, on the persistence side:

```
query object
  -> assertQueryableFields   field outside the entity's whitelist -> throw
  -> buildFilterConditions   field unresolvable in the context    -> throw
  -> SQL
```

The two whitelists are deliberately both present: the permit-list is what a caller may ask for, the
whitelist is what an entity may be asked about. Delete the permit-list and every listable column
becomes filterable and sortable through the wire; delete the whitelist and an internal caller that
skips the parser reaches the same columns directly.

## Migration Plan

1. `db` first: `FilterNode`, `notBetween`, dialect + escaping, the context signature, throw-on-
   unresolvable, `search` and the JSON-string transforms removed.
2. `jsonapi` second: the bracket parser, `defineJsonApiQuery`, the `400` screening, sparse-fieldset
   empty-value semantics, the renderer, and the round-trip test.
3. The type-level conformance assertion in `db`, once both shapes exist.
4. Release both through Nx Release as independent versions; products pick them up through the
   workspace `catalog:`.

No fallback path and no deprecation window - the old surface has no consumer to keep working.

## Open Questions

- `nx release --specifier minor` on `0.1.1` produced `0.1.2` in a dry run rather than `0.2.0`. That is
  unresolved and blocks calling either release "the breaking one" by version alone.
- `include` is parsed and permit-listed here, but nothing in either package applies it - building the
  compound document is the gateway's job. Whether `jsonapi` should also carry that assembly is a
  separate question this change does not answer.
