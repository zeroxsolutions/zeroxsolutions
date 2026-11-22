# @zeroxsolutions/query

What a client may ask of a read: page, sort and filter a collection, and select and include on
either kind - declared once, enforced once, in the JSON:API spelling.

## Install

```sh
pnpm add @zeroxsolutions/query
```

Peer dep: `zod`. Nothing else - no framework, no envelope, no driver.

## One declaration, one guard, one spelling

| Holds                                                    | Wire                                                                                    | Read by                      |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------- |
| the permit-list, the guard, the parsed shape, the errors | `?page[limit]=20&filter[f0][condition][path]=name&fields[classes]=name&include=subject` | a bracket tokenizer, by hand |

**One wire spelling, so a call site has nothing to choose.** A second encoding of the same
`GuardedCollectionQuery` bought no capability and made every schema file a decision nobody had a rule
for; `renderCollectionQuery` puts the same families on a service-to-service hop.

```ts
import { collectionQuerySchema, permitsFor } from '@zeroxsolutions/query';

const p = permitsFor(classResource.attributes, { relationships: classResource.relationships });
const classQueryPermits = {
  ...p.sort(['name', 'createdAt']),
  filterable: { ...p.filter('name', ['equals', 'contains']), ...p.relationship('subject', ['equals', 'in']) },
  filterItem: filterValueSchema, // the executor's vocabulary - this package names no operator
} as const;

createRoute({ request: { query: collectionQuerySchema(classQueryPermits) } });
const { offset, limit, sort, filter } = c.req.valid('query'); // already narrowed
```

The schema pipes through the guard, so there is no second call to remember and no way to read the
query while skipping the permit-list.

Every filter a schema takes comes from `permitsFor`: `.filter` names a path into the attributes the
document publishes, and `.relationship` names one of its relationships, filtered by the id it points
at. A hand-typed `filterable` entry does not compile there, so a schema cannot grant a name the
document never publishes. `guardCollectionQuery` and `parseCollectionQuery` still take a plain
permit list.

A path runs to three segments unless the declaration says otherwise: `permitsFor(schema, { depth: 4 })`
lets `.filter`, its `requires` and `.sort` name `appeal.review.attributes.outcome`. The depth bounds the
type checker's work alone; the declaration walks the schema for a path of any length.

`collectionLinks` repeats the request as the client sent it, each of the five links the same request
with only `page[offset]` changed - so a filter, sort, fieldset or computed field the client asked for
rides along unchanged, and the page a collection has none of is `null` rather than a link to itself.

```ts
import { collectionLinks } from '@zeroxsolutions/query';

const links = collectionLinks(c.req.path, c.req.query(), { offset: query.offset, limit: query.limit }, total); // { self, first, prev, next, last }
```

A client reads a link back with `pageOffsetOf`, the `page[offset]` it asks for. A path with no origin reads as an
absolute URL does, and a null link, one naming no offset, or one naming anything but a non-negative integer answers
`undefined`, which is what a paged query's next-page reader takes as no next page:

```ts
import { collectionLinks, pageOffsetOf } from '@zeroxsolutions/query';

const { next, last } = collectionLinks('/v1/classes', { 'page[offset]': '20' }, { offset: 20, limit: 20 }, 65);
pageOffsetOf(next); // 40
pageOffsetOf(last); // 60
pageOffsetOf(null); // undefined
```

### A read whose criteria come in the body

A read served by the HTTP QUERY method (RFC 10008) takes its criteria in a form-urlencoded body, so that a
personal value such as an email in `filter[email]` stays out of every URL; RFC 10008 section 4 asks the same of
any URL the server hands back. The parser and the schema read the decoded body as they read a query string, since
both are the same flat map of bracket keys.

Do not hand that body to `collectionLinks`. A link is a GET URL, so it would either copy `filter[email]` back into
`self` and `next`, or, with the criteria left out, ask for a page of the unfiltered collection. JSON:API 1.1's note
on `self` says the link must carry every query parameter that produced the document, filtering included, and
json-api/json-api#1502 says the same of the pagination links. The same version makes `self` and every pagination
link optional, so a body query's response writes no `links` at all and carries its page in `meta` with
`collectionPageMeta`. The client sends `meta.page.next` back as `page[offset]` in its next body, with the criteria
unchanged, and stops at `null`, the way Elasticsearch's `search_after` and Google's AIP-158 page tokens page a
search:

```ts
import { collectionPageMeta, collectionQuerySchema } from '@zeroxsolutions/query';

const query = collectionQuerySchema(permits).parse(await c.req.parseBody());
// ...read the page and count the rows...
return c.json({ data, meta: collectionPageMeta({ offset: query.offset, limit: query.limit }, total) });
// meta: { total: 65, page: { offset: 20, limit: 20, first: 0, prev: 0, next: 40, last: 60 } }
```

`total` sits at the top of `meta`, where a counted GET collection already carries it.

A shareable link for a body query needs a URL that names the query without its criteria: a stored query the server
answers with a GET-able `Location` (RFC 10008 section 2.4), as proposed in json-api/json-api#784. Its links are that
URL plus `page[...]`, which satisfy the `self` note. It needs a store with an expiry and an owner, and is a later
opt-in rather than part of this package today.

A read-one has no page to walk and no ordering over one row, so `resourceQuerySchema` declares the
two families that are left - the ones that shape the **document** rather than the page.
`CollectionQueryPermits` extends `ResourceQueryPermits`, so a type gaining an attribute cannot become
selectable on one endpoint and not the other.

```ts
import { resourceQuerySchema } from '@zeroxsolutions/query';

const classQueryPermits = {
  type: 'classes', // the type a read starts from
  relationships: relationsOf(schema, 'classesTable'), // @zeroxsolutions/db/utils
  fields: { classes: ['name', 'subject'], subjects: ['name'] }, // columns and relations, as the table names them
  computed: { classes: ['openState'] },
  include: ['subject'],
} as const satisfies ResourceQueryPermits;

createRoute({ request: { query: resourceQuerySchema(classQueryPermits) } });
const { fields, include } = c.req.valid('query'); // PermittedResourceQuery<typeof classQueryPermits>
```

The guard answers every permitted type: one the request gave no fieldset reads under its whole permitted list, so
a finder handed the query loads what the resource publishes and nothing the permit-list left out. `computed` names
the fields a route computes rather than reads - a client may name one in a fieldset, and the guarded query never
carries it, so a finder never looks for a column of that name. Given as a map instead of a list, each name carries the
`ComputedRead` it needs loaded - `{ openState: { columns: ['timeZone'], relations: { openingHours: {} } } }` - which
`findOptionsOf` in `@zeroxsolutions/jsonapi` loads whatever the fieldset asked. `include` is never filled: an unsent include stays unsent.

Declared `as const`, the permit-list types the result: each fieldset holds only the names it permits. `findOptionsOf`
in `@zeroxsolutions/jsonapi` turns the guarded query into the options `@zeroxsolutions/db`'s finders take, walking an
include path through `relationships` to find each type's fieldset. A caller forwarding a query to another service guards it
again under that service's permit-list with `guardResourceQuery`, which narrows the fieldsets the same way.

## Why the reading is hand-written

The grammar puts its information in the query-string **key** - `filter[f0][condition][path]=name` -
which no schema can express, so `bracket-params` and `filter-params` tokenize it by hand. That reading
stops the moment it has produced a tree.

Everything after the tree is `guardCollectionQuery`, and it is where every bound lives: a `maxDepth`
enforced inside the reader would be enforced against the shape the reader happened to build, rather
than against the permit-list the endpoint declared.

## An omitted permit-list permits nothing

A column added to a table later is refused until someone names it, rather than exposed until someone
hides it. `sortable` carries the same weight as `filterable`: paging a hidden column's order reveals
it without ever reading the field. Bind `CollectionQueryPermits`'s `Field` and `Op` type parameters
and a dropped column turns every collection read naming it red, while a mistyped operator is a
compile error rather than a `400` nobody sees until a client sends that filter.

## Two kinds of refusal, answered differently

A **shape** breach - a family that is not readable, a parameter the permit-list never declared -
is a `ZodError` a validation hook renders field by field. A
**permit-list** breach raises `QueryNotPermitted` (carrying the offending `parameter`), which
travels past `safeParse` so the transport maps it **by type** to its own status and code. Neither
error carries a status or a wire code of its own: `@zeroxsolutions/server`'s `createErrorHandler`
answers a `QueryNotPermitted` itself, before `resolve` ever sees it, as `400` with
`<namespace>.query_not_permitted` and the parameter in `source.parameter` - a surface never maps it
through its own `defineErrorMap`.

A page value that is not a whole number in range is refused the same way - `page[offset]` from 0,
`page[limit]` from 1. The one exception is a `limit` that IS such a number but exceeds `maxLimit`:
that alone is **clamped** to it, so a client asking for more is served fewer without being told.

`filter[<name>]=a` is the shorthand for `equals` (or for `in [a]` on a name that grants `in` alone,
not `equals`), and `filter[<name>]=a,b` reads as `in`. The long form (`filter[<label>][condition]...`)
is never split on a comma: only the shorthand's one value carries that grammar.

## API reference

The version-accurate API **is the shipped types** - every export carries TSDoc, compiled into
`dist/**/*.d.ts`.

## Building & testing

```sh
pnpm nx build @zeroxsolutions/query
pnpm nx test @zeroxsolutions/query
```
