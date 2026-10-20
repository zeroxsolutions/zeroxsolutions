# A route's search params, bound to the read they ask for

Measured at zeroxsolutions `f9abbf4` (branch `feat/routing-search`, PR #19), `@zeroxsolutions/query` `0.7.1`,
travel `5004debf`. Second of the three parts of #9. The first part, `defineSearch`, reads and builds a
route's search params; this part maps what it read onto the collection read the screen asks the gateway
for.

## Why

`addressing-a-screen` puts the one place a screen word meets an API field in one function, typed against
the route's permit list. Travel writes that function by hand on four screens, and each repeats the same
steps around `renderCollectionQuery`:

| Screen                     | Function            | What it maps                                                                                                                                                                       |
| -------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| back-office `/places`      | `toPlaceListQuery`  | `q` to `name contains`, `region` to `province contains`, `status` to `status equals`; a column to a sort field; page and size to a window; a fixed fieldset                        |
| back-office `/sent-emails` | its list query      | three `equals` filters, a sort, a window                                                                                                                                           |
| web-app `/search`          | `placesSearchQuery` | two facets to `in`, a chip to `openNow equals true` when on; an order table; a window; a fieldset; plus `searchTerm` and `facetCounts`, which are not part of the collection query |
| back-office `/moderation`  | `toModerationRead`  | the tab picks one of two collections, each with its own permit list; a facet to `equals` or `in`                                                                                   |

The repeated steps are: leave out a filter whose value is empty, turn `-column` into a field and a
direction, turn page and size into an offset and a limit, and attach the fieldset. Each step is written
again per screen, and only the condition literals are checked against the permits. A size the route
offers past the permit list's `maxLimit` is checked nowhere: the gateway clamps the page while its
`links` step by the size asked for, so a reader skips rows while every status stays 200.

`@zeroxsolutions/query` already types a client's query against a permit list: `ClientCollectionQuery<P>`,
`ClientFilterCondition<P>`, `SortableOf<P>`, `ClientFieldsets<P>`, `ClientInclude<P>`, and
`collectionQuery<P>(query)`, which renders the parameters the gateway's route reads. The binding answers
that `ClientCollectionQuery<P>`.

## The shape

```ts
import type { placeQueryPermits } from '@zeroxsolutions/api/schema';
import { collectionQuery } from '@zeroxsolutions/query';
import { bindQuery } from '@zeroxsolutions/routing/search';
import { search } from '@/routes/web-routes';

export const searchQuery = bindQuery<typeof placeQueryPermits>()(search, {
  filter: {
    activity: ['activity', 'in'],
    trait: ['trait', 'in'],
  },
  where: (state) => (state.open ? [{ field: 'openNow', operator: 'equals', value: true }] : []),
  sort: { match: 'relevance', added: 'createdAt', name: 'name' },
  fields: { places: ['name', 'province', 'knownFor'] },
});

// page.tsx
const { state } = search.read(searchParams);
const query = {
  ...(state.q === '' ? {} : { searchTerm: state.q }),
  facetCounts: 'activities,traits',
  ...collectionQuery<typeof placeQueryPermits>(searchQuery.toQuery(state)),
};
```

`bindQuery<P>()` is called twice so that `P` is the one type argument written and the route and the map
are inferred. `P` is the gateway's permit list imported as a type, the way travel's screens import it
today, so nothing of the gateway reaches the bundle.

`bindQuery` lives in `src/search/bind-query.ts` and is exported from `./search`. It takes no subpath of its
own: every screen that binds a route has already imported `./search` to declare it, so a second entry
would serve the same consumers, which `releasing-a-library` calls a split cut along the wrong axis.

## The map

| Member     | Holds                                                            | Checked against `P`                                                                       |
| ---------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `filter`   | per route key, a `[field, operator]` pair                        | the pair is one `ClientFilterCondition<P>` grants, and its value takes what the key holds |
| `where`    | `(state) => ClientFilterCondition<P>[]`, appended after `filter` | each condition, by the same type                                                          |
| `sort`     | per column of the route's `sortOf` key, a field                  | every column is mapped, onto a field in `SortableOf<P>`                                   |
| `fields`   | the fieldset sent on every read                                  | `ClientFieldsets<P>`                                                                      |
| `include`  | the relationships sent on every read                             | `ClientInclude<P>[]`                                                                      |
| `maxLimit` | the permit list's `maxLimit`, where its type is a wide `number`  | not applicable                                                                            |

Every member is optional. A key of kind `record`, the page and size keys, and the `sortOf` key cannot be
named in `filter`; the type offers no slot for them.

What a key holds is the value it reads as without `null`, and for a `flag` without `false`. A pair
compiles only where that value is assignable to the value the condition takes:

| Kind             | Holds                            | Pairs that compile, for example                                                                                         |
| ---------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `text`           | `string`                         | `contains`, `equals` on a text field                                                                                    |
| `oneOf(values)`  | the offered values               | `equals` on a field whose type holds every offered value                                                                |
| `listOf(values)` | an array of them                 | `in` on a field whose type holds every offered value                                                                    |
| `flag(word)`     | `true`                           | `equals` on a boolean field                                                                                             |
| `numeric(...)`   | `number`                         | a comparison on a number field                                                                                          |
| `day()`          | the day as a `YYYY-MM-DD` string | an operator on a field whose wire type is that string; a field typed as a `Date` does not compile, and `where` converts |

A value an operator takes as a range (`between`) or none at all (`isNull`) has no key kind holding it,
so such pairs never compile from `filter`; `where` writes them.

## `toQuery`

`toQuery(state)` answers `ClientCollectionQuery<P>`. It reads `state` only and never throws.

- **Filters:** one condition per mapped key, in the order `filter` names them, `{ field, operator, value }`
  with the key's value as it is. A key is left out when it holds `null`, `''`, `[]` or `false`, and sent
  otherwise, including when it holds its default: a default of `oneOf(..., { default: 'open' })` still
  asks for the open rows. A flag is sent as `true` only, because `false` asks for the rows that are off.
  Then `where(state)`'s conditions. No `filter` member at all where the list is empty.
- **Sort:** where the route declares a `sortOf` key and it holds a value, one sort per word: the column's
  field, `desc` for a `-` ahead of it and `asc` otherwise, in the order the key holds them. No `sort`
  member where the key holds `null`. A route whose sort has a default therefore always sends one, which
  is what `/places` sends today.
- **Window:** where the route declares `paging`, `offset = (page - 1) * size` and `limit = size`, with the
  fixed size of `paging({ size })`. Both always, because the gateway renders its `links` over the limit
  it was sent.
- **Document:** `fields` and `include` as declared.

`searchTerm`, `facetCounts`, and a choice between two collections stay in the screen's own function, as
in the example above: they are not part of `ClientCollectionQuery<P>`. `/moderation` declares one binding
per collection and picks between them by tab.

## `maxLimit`

Every size the route offers must fit the permit list's `maxLimit`.

| `P`'s `maxLimit`           | Check                                                                                                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a literal (`50`)           | a compile error on the route argument where an offered size exceeds it, naming the limit                                                                         |
| a wide `number`, or absent | none in the type. Where the map passes `maxLimit`, `bindQuery` throws a `RangeError` naming the sizes past it, once, when the module declaring the binding loads |

Travel's catalogue declares its place permits `as const` with `maxLimit: MAX_PAGE_SIZE`, which
`@zeroxsolutions/db` exports as `100`, and the gateways spread that list, so the literal reaches `P` and
the type check applies there. The runtime check is for a permit list whose `maxLimit` was typed wide.
It needs the offered sizes, so the size key `paging({ sizes })` declares carries them (below). A fixed
`paging({ size })` is checked at runtime only, since its size is not a literal in the type.

## What part 1 gains

These change `src/search/` as merged by PR #19, which is unreleased, so no published signature moves:

- `SearchRoute` gains `keys`, the declarations it was defined with. `bindQuery` reads the route's sort,
  page and size keys from it.
- The key `sortOf` declares carries `sorting: true`, so the type and `toQuery` can find the sort key under
  whatever name it was declared.
- The size key `paging({ sizes })` declares is typed `SizeKey<Size>`, carrying
  `paging: { part: 'size', sizes }`, so the type can read the offered sizes and `toQuery` can find the
  key. `PageKey` already marks the page key the same way.
- `./search` additionally exports `bindQuery` and the types its signature names: `QueryMapOf`,
  `SearchQuery` and `SizeKey`. Part 1 learnt from TS2883 that a consumer emitting declarations cannot
  name a type the entry hides.

## The dependency on `query`

- `src/search/bind-query.ts` imports `@zeroxsolutions/query` with `import type` only, and `toQuery` builds
  plain objects. The built `dist/search/` holds no import of the package.
- `package.json` declares `"@zeroxsolutions/query": "^0.7.1"` in `peerDependencies`, marked optional in
  `peerDependenciesMeta`, the shape `react` has. A consumer that never calls `bindQuery` installs nothing:
  the `.d.ts` that names the package is skipped under `skipLibCheck`, which travel and this repository
  both set. `devDependencies` gains the package as `workspace:*` and `zod`, which the specs' permit list
  and `query`'s own types need.
- `@nx/dependency-checks` treats a declared peer no file imports at runtime as obsolete, the case
  `react` already meets; `ignoredDependencies` gains the package with its reason beside it.

## Out of scope

- `searchTerm`, `facetCounts`, and choosing a collection by tab, for the reasons under `toQuery`.
- A filter's `requires` and a sort's `sortRequires` (a price compared without its currency). The guard
  enforces them at the gateway, and no screen binds such a field today.
- Moving travel's screens onto `bindQuery`, which is the work after part 3.
- Which control writes the URL and how. That is the third part.

## Testing

Every function is pure; every spec is a unit spec beside its module under `src/search/`, written before
the code.

| Spec                                           | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bind-query.spec.ts`                           | each kind sent and left out; a default still sent; a flag sent as `true` only; `where` after `filter`; no `filter` member when empty; a sort word with and without `-`, several in order, none when `null`; offset and limit with chosen and fixed sizes; a route without paging; `fields` and `include`; the `RangeError` for a wide `maxLimit`, and none when the sizes fit                                                                                                      |
| `bind-query.spec.ts`, against the real package | `collectionQuery` from `@zeroxsolutions/query` renders a `toQuery` result to the parameters the gateway reads (`page[offset]`, `sort`, `filter[status]`, `filter[activity]=beach,diving`, the labelled form for `contains`). No double: the package is a dev dependency and the spec runs it                                                                                                                                                                                       |
| `bind-query.types.spec.ts`                     | `@ts-expect-error` on a field `P` does not filter, an operator the field is not granted, a list onto an operator taking one value, text onto an enum field, an offered value outside the field's enum, a `record` key, a key the route does not declare, a sort column onto a field `P` does not sort by, a `where` condition on an unpermitted field, and a size past a literal `maxLimit`; one map that names every member compiles. One runtime case, as part 1's type spec has |
| `src/search/index.spec.ts`                     | `./search` imports with `@zeroxsolutions/query` mocked to throw, which pins that the subpath never loads the package                                                                                                                                                                                                                                                                                                                                                               |

The specs' permit list sits in `bind-query.testing.ts`, declared `as const` with zod types, modelled on
travel's place permits: a text field with `contains`, an enum with `equals` and `in`, a facet with `in`,
a boolean with `equals`, a `sortable` list and a literal `maxLimit`.

## Release

- Branch `feat/routing-search-query`, stacked on `feat/routing-search`. Its PR targets that branch and
  moves to `master` once #19 merges.
- `@zeroxsolutions/query` and `zod` enter the lockfile through devDependencies, so a `chore` commit of
  its own adds them, and every `feat(routing)` commit stays inside `packages/routing/`.
- If #19 has not been published by then, both parts ship in one version, which
  `nx release version --projects=@zeroxsolutions/routing` derives. Publishing waits for the user.
- The README's search section gains one `bindQuery` example, run by hand before the release.
