# @zeroxsolutions/query

What a client may ask of a read: page, sort and filter a collection, and select and include on
either kind - declared once, enforced once, in **two wire spellings**.

## Install

```sh
pnpm add @zeroxsolutions/query
```

Peer dep: `zod`. Nothing else - no framework, no envelope, no driver.

## One declaration, one guard, two spellings

| Import                          | Wire                                               | Parsed by                                                |
| ------------------------------- | -------------------------------------------------- | -------------------------------------------------------- |
| `@zeroxsolutions/query`         | -                                                  | the permit-list, the guard, the parsed shape, the errors |
| `@zeroxsolutions/query/http`    | `?limit=20&filter=[{"field":"name",...}]`          | **zod alone** - the structure arrives as JSON            |
| `@zeroxsolutions/query/jsonapi` | `?page[limit]=20&filter[f0][condition][path]=name` | a bracket tokenizer, by hand                             |

**The subpath is the only thing that differs at a call site.** Both spellings export the same names
and both produce the same `GuardedCollectionQuery`, so swapping `/http` for `/jsonapi` changes how
clients write a filter and nothing else - not the permit-list, not the handler, not the finder that
consumes it.

```ts
import { collectionQuerySchema } from '@zeroxsolutions/query/http'; // or /jsonapi
import type { CollectionQueryPermits } from '@zeroxsolutions/query';

const classQueryPermits = {
  sortable: ['name', 'createdAt'],
  filterable: { name: { operators: ['equals', 'contains'] } },
  filterItem: filterValueSchema, // the executor's vocabulary - this package names no operator
} satisfies CollectionQueryPermits<typeof filterValueSchema, keyof ClassRow & string, FilterOperator>;

createRoute({ request: { query: collectionQuerySchema(classQueryPermits) } });
const { offset, limit, sort, filter } = c.req.valid('query'); // already narrowed
```

The schema pipes through the guard, so there is no second call to remember and no way to read the
query while skipping the permit-list.

`collectionLinks` answers the same query back as the five links a page carries, each the caller's own
query at a different offset - so the filter, sort and fieldset that produced the page ride along, and
the page a collection has none of is `null` rather than a link to itself.

```ts
import { collectionLinks } from '@zeroxsolutions/query/http'; // or /jsonapi

const links = collectionLinks(c.req.path, query, total); // { self, first, prev, next, last }
```

A read-one has no page to walk and no ordering over one row, so `resourceQuerySchema` declares the
two families that are left - the ones that shape the **document** rather than the page.
`CollectionQueryPermits` extends `ResourceQueryPermits`, so a type gaining an attribute cannot become
selectable on one endpoint and not the other.

```ts
import { resourceQuerySchema } from '@zeroxsolutions/query/http'; // or /jsonapi

createRoute({ request: { query: resourceQuerySchema({ fields: { classes: ['name'] }, include: ['subject'] }) } });
const { fields, include } = c.req.valid('query'); // already narrowed
```

## Why the split is by parser and not by name

`/http` needs no grammar: the structure arrives as JSON, which zod reads directly, so a family is one
`JSON.parse` and a shape. `/jsonapi` puts its information in the query-string **key** -
`filter[f0][condition][path]=name` - which no schema can express, so that half carries a hand-written
tokenizer. It stops the moment it has produced a tree; everything after the tree is shared.

That shared half is `guardCollectionQuery`, and holding it once is the point. A bound like `maxDepth`
kept inside each parser would drift between the two, and neither spelling's own suite would notice.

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
error carries a status or a wire code of its own, so both work under any error shape - pair them
with `@zeroxsolutions/response`'s `defineErrorMap` where that is what you answer with.

The page window is answered differently by the two spellings. In `./http` a `limit` past
`maxLimit` is **refused**, the same posture as every other family there; `./jsonapi` **clamps**
it to `maxLimit` instead, so a client asking for more is served fewer without being told.

## API reference

The version-accurate API **is the shipped types** - every export carries TSDoc, compiled into
`dist/**/*.d.ts`.

## Building & testing

```sh
pnpm nx build @zeroxsolutions/query
pnpm nx test @zeroxsolutions/query
```
