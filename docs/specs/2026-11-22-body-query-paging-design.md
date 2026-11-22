# Paging a body query's collection without links: `@zeroxsolutions/query`

Measured at zeroxsolutions `45c39a9` (origin/master), on 2026-11-22. This replaces the first version of
this spec, which narrowed the parameters `collectionLinks` copies (`families`); the section "Why not
narrow the links" says why that was withdrawn.

## Why

`collectionLinks(path, received, page, total)` writes each pagination link as the request the client
sent with only `page[offset]` changed, every received parameter copied into its query string.

A read served by the HTTP QUERY method (RFC 10008) takes its criteria in the request body, as a
`application/x-www-form-urlencoded` map of the same bracket keys, so that a personal value such as
`filter[email]` stays out of every URL: RFC 10008 section 4, CWE-598, OWASP ASVS 5.0.0 14.2.1. A route
that hands that body to `collectionLinks` writes the value straight back into `self` and `next`, and
from there into browser history, proxy logs and a span's `url.query`.

## Why not narrow the links

A link is a GET URL. JSON:API 1.1 defines no other method for a link and no member that would carry
one ("Link objects"; no extension adds one).

- A `next` of `?page[offset]=20` with the criteria left out, fetched with GET, answers the next page
  of the **unfiltered** collection. It is a link to a different question.
- The 1.1 note under top-level `self` says the client "should be able to use the provided link without
  applying any additional information. Therefore the link must contain the query parameters provided
  by the client to generate the response document", filtering included. json-api/json-api#1502 (dgeb,
  spec editor): pagination links "should also include whatever params are present on self".

So no link can be written for a body query without either the criteria (the leak) or a server-held
name for them.

## What JSON:API 1.1 allows instead

Top-level `links`, `self` and every pagination link are MAY ("Top Level", "Pagination"), and "Keys
MUST either be omitted or have a null value to indicate that a particular link is unavailable".
Pagination "applies to any endpoint that responds with a resource collection as primary data,
regardless of the request type". `meta` may hold any member.

A response that writes no `links` and carries its page in `meta` is therefore conformant. It is how the
APIs that keep criteria in a body page today: the client sends the next position back in the next
body, with the criteria repeated (Elasticsearch `search_after`, Google AIP-158's `page_token` with every
other parameter unchanged, Microsoft Graph Search's `from`/`size`). RFC 10008 section 2.8 leaves paging
to the query format.

## The addition

In `src/collection-links.ts`, beside `pageOffsets`, exported from the package root:

```ts
/** Where one page of a collection sits, and the offsets of the pages around it; `null` where there is none. */
export interface PagePosition extends PageOffsets {
  offset: number;
  limit: number;
}

/** The `meta` of a page a body query read: the house's `total`, and the page's position under `page`. */
export interface CollectionPageMeta {
  total: number;
  page: PagePosition;
}

export function collectionPageMeta(page: Pagination, total: number): CollectionPageMeta;
```

A QUERY route answers `{ data, meta: collectionPageMeta(page, total) }` and writes no `links`. The client
re-sends its QUERY with `page[offset]` set to `meta.page.next`, and stops at `null`.

`total` stays a top-level member of `meta`, as `countedCollectionMetaSchema` in
`@zeroxsolutions/response` already reads it, so a GET client's reader reads a QUERY response's total
unchanged.

## Why a sibling function, not an option of `collectionLinks`

The opt-in is "this response has no links and its page is in `meta`". `collectionLinks` returns the
`links` object; an option that made it return nothing would be a call the route can simply not make,
and it has no way to write `meta`. What the package is missing is the `meta`, so the opt-in is calling
`collectionPageMeta` in place of `collectionLinks`. It takes no path and no received parameters, so it
cannot copy a criterion anywhere. `collectionLinks` is untouched, so every GET caller and every existing
spec is unchanged.

## Shareable links, later

A body query that needs links (a shareable `self`, a crawling client, the cursor-pagination profile)
gets them from a stored query: the server keeps the criteria and answers with a GET-able `Location`
(RFC 10008 section 2.4) or a `303` to it (section 2.5), as ethanresnick proposed in json-api#784. Its
links are that URL plus `page[...]`, which meet the 1.1 `self` note and carry no criterion. It needs a
store with an expiry, ownership and erasure, so it is a later opt-in, not part of this change.

## The body is already readable

`parseCollectionQuery`, `parseResourceQuery` and `collectionQuerySchema` each read a flat
`Record<string, string | undefined>`, which is what decoding a form-urlencoded body gives:
the keys are the bracket keys a query string holds, and `renderCollectionQuery` writes a flat map with
no repeated key. Two specs pin it, one through a Hono route answering `QUERY`.

## Release

A backwards-compatible addition, committed as `feat(query)` inside `packages/query/` alone; `nx release`
derives the version and writes the changelog entry from that commit (`CLAUDE.md`, "Releasing"), so
neither is edited by hand. The withdrawn `families` commit is reverted rather than rewritten, since the
branch is pushed.
