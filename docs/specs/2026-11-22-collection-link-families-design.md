# The parameter families a collection's links carry: `@zeroxsolutions/query`

Measured at zeroxsolutions `45c39a9` (origin/master), on 2026-11-22.

## Why

`collectionLinks(path, received, page, total)` writes each of the five pagination links as the request
the client sent with only `page[offset]` changed: every entry of `received` is copied into the link's
query string, in the order received.

A read served by the HTTP QUERY method (RFC 10008) takes its criteria in the request body, as a
`application/x-www-form-urlencoded` map of the same bracket keys, so that a personal value such as
`filter[email]` stays out of every URL. A route that hands that body to `collectionLinks` as `received`
writes the value straight back into `self`, `next` and the rest, and from there into the browser's
history, every proxy log and the `url.query` attribute of a span. OWASP ASVS 4.0.3 requirement 8.3.1
and CWE-598 name the defect.

The route cannot hand over the URL's parameters alone instead: `page[offset]` and `page[limit]` may
arrive in the body too, and a link that drops them walks from the wrong page.

## The option

In `src/collection-links.ts`, exported from the package root:

```ts
/** What a caller may narrow about the links `collectionLinks` writes. */
export interface CollectionLinksOptions {
  /**
   * The parameter families copied from `received` into each link, by base name (`page`, `sort`, `filter`,
   * `fields`, `include`, or any other); a received parameter in none of them is left out. Every received
   * parameter is copied when this is omitted. `page[offset]` is written whatever this names.
   */
  families?: readonly string[];
}

export function collectionLinks(
  path: string,
  received: Readonly<Record<string, string | undefined>>,
  page: Pagination,
  total: number,
  options?: CollectionLinksOptions,
): CollectionLinks;
```

A QUERY route writes `collectionLinks(c.req.path, body, page, total, { families: ['page'] })`.

A parameter belongs to a family as `isInFamily(name, base)` in `src/bracket-params.ts` already decides
for the parser: the base name followed by zero or more bracket segments, so `filter` names
`filter[f0][condition][value]` and `include` names the bare `include`. A name that only starts with a
base, `sortx` for `sort`, is in no family.

`page[offset]` is the one parameter each link writes for itself, so it is written whether `page` is
named or not; naming `page` decides only whether `page[limit]` is copied as received.

## Why this shape

- **An allow-list, not a deny-list.** A list of families to leave out fails open: a family the caller
  did not think of, or one a later client sends, lands in the URL. A list of families to carry leaves
  out everything it does not name, which is the direction a privacy control has to fail in.
- **Families, not keys.** The filter grammar writes positional labels (`filter[f0][condition][value]`),
  so a key list cannot name a filter's value ahead of time. The family is already the package's unit:
  the parser, `isInFamily` and `parseBracketFamily` all read the query that way.
- **One field, not a flag.** A `pageOnly: true` flag answers the QUERY case and nothing else; the list
  answers it with the same one entry and also lets a route keep `sort` or `include`, which carry no
  personal value, when its links should.
- **An options object as an optional fifth argument.** The four positional arguments stay as they are,
  so every existing call compiles and behaves unchanged, and the object names its one field at the
  call site.

## What stays the same

With `options` or `options.families` omitted the function takes the path it takes today, and every
spec in `src/collection-links.spec.ts` passes unchanged.

## The body is already readable

`parseCollectionQuery`, `parseResourceQuery` and `collectionQuerySchema` each read a flat
`Record<string, string | undefined>`, which is what decoding a form-urlencoded body gives
(`Object.fromEntries(new URLSearchParams(body))`): the keys are the same bracket keys a query string
holds, and `renderCollectionQuery` writes a flat map with no repeated key, so nothing is lost to the
decoding. No spec pinned that. One is added: a query rendered, sent as a form body and decoded reads
back unchanged through `parseCollectionQuery` and through `collectionQuerySchema`.

## Release

A backwards-compatible addition, committed as `feat(query)` inside `packages/query/` alone; `nx release`
derives the version and writes the changelog entry from that commit (`CLAUDE.md`, "Releasing"), so
neither is edited by hand. `db`, `jsonapi`, `routing` and `server` depend on the package and take the
dependency-only bump.
