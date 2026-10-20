# A route's search params, declared beside its path

Measured at zeroxsolutions `341e626`, travel `5004debf`, nuqs `2.10.1`. First of the three parts of #9.
This part declares a route's search params and reads and builds them. Binding a route to a permit list
is the second part and is out of scope here.

## Why

A web app screen keeps its filters, order, page and open record in its URL. In travel, six screens each
hand-write the module that reads and builds that URL, 955 lines between them:

| Screen                                  | Module                                         | Lines |
| --------------------------------------- | ---------------------------------------------- | ----- |
| web-app `/search`                       | `search/_lib/search-address.ts`                | 253   |
| web-app `/trips`                        | `trips/_lib/trip-tab.ts`                       | 18    |
| web-app `/lost-documents/[countryCode]` | `[countryCode]/_lib/lost-documents-address.ts` | 95    |
| back-office `/places`                   | `places/_lib/place-list-query.ts`              | 236   |
| back-office `/sent-emails`              | `sent-emails/_lib/sent-email-list-query.ts`    | 141   |
| back-office `/moderation`               | `moderation/_lib/moderation-address.ts`        | 212   |

Each screen writes the same pieces again: a first-value reader (`one()` three times, `first()`,
`many()[0]`), `MAX_PAGE = 1_000_000` four times, a `URLSearchParams` builder that skips defaults, a
patch-style href that resets the page, a sheet href, a page count, `PAGE_SIZES = [10, 20, 50]` three
times and an "is filtered" predicate four times.

The copies have already drifted apart:

- A repeated key keeps every value on `/search` (`activity=beach&activity=diving`), keeps the first on
  `/moderation` (`type=post&type=comment` reads as `post`), and reads as `all` on `/trips`
  (`status=planning&status=done`).
- Reset drops sort, size and the open sheet on `/places` and `/sent-emails`, and keeps status and size
  on `/moderation`.
- `/sent-emails` spells ascending as `sort=created`, where every other screen writes `-` for
  descending.
- Only `/search` caps free text.

Nothing types any of it either. A key misspelt in an href call, or a value the screen does not offer,
compiles and shows up as a link that silently lists everything.

`@zeroxsolutions/routing` already holds the frontend's route table: `createStaticRoute`,
`createDynamicRoute` and `isMatch`, with `path-to-regexp` as its one dependency. A screen's URL state
belongs beside its route. `@zeroxsolutions/query` owns a different thing, the permit list an API read
is checked against, and the second part of #9 joins the two.

## The shape

A new subpath, `@zeroxsolutions/routing/search`, exports `defineSearch`. It takes a route the root
already builds and the route's key declarations, and returns that same route with its search functions
added.

```ts
import { createStaticRoute } from '@zeroxsolutions/routing';
import { defineSearch, text, oneOf, sortOf, paging, record } from '@zeroxsolutions/routing/search';

export const placesRoute = defineSearch(
  createStaticRoute('/places', () => '/places'),
  {
    q: text({ max: 200 }),
    status: oneOf(PLACE_STATUSES),
    region: text({ max: 200 }),
    sort: sortOf(['place', 'region', 'status', 'updated'], { default: '-updated' }),
    ...paging({ sizes: [10, 20, 50], default: 10 }),
    place: record(isPlaceId, { also: ['new'] }),
  },
);
```

The object key is the URL key, and nothing renames it. A key is the screen's own word, chosen when the
route is declared.

The returned route keeps `pathname`, `matcher` and `build()`, and adds:

| Member                       | Answers                                                      |
| ---------------------------- | ------------------------------------------------------------ |
| `build(state, changes?)`     | the href of a state, with `changes` applied                  |
| `read(searchParams)`         | `{ state, canonicalHref, repeated }`                         |
| `reset(state)`               | the href with every filter cleared                           |
| `isFiltered(state)`          | whether any filter differs from its default                  |
| `lastPage(state, total)`     | the last page a total fills, only where `paging` is declared |
| `fromForm(formData)`         | the href a submitted GET form names                          |
| `carried(state, { except })` | the `[name, value]` pairs a form carries as hidden inputs    |

On a route built by `createDynamicRoute`, each member that answers an href takes the path params
first: `build(params)`, `build(params, state, changes?)`, `read(params, searchParams)`,
`reset(params, state)`, `fromForm(params, formData)`.

The package answers values and strings only. It never redirects, never navigates and never chooses
between pushing and replacing a history entry. The page and the component do that.

The published types are named, and every export is annotated with them rather than left to its body:
`SearchKey<Value, Role>` for one declaration, `SearchKeys` for the object of them,
`SearchRoute<Route, Keys>` for what `defineSearch` returns, and `SearchState<Route>`,
`SearchChanges<Route>` and `SearchRead<Route>` for what its members take and answer.

## Key kinds

Every key has a role, which decides what Reset does to it and whether changing it sends the reader back
to the first page.

| Role   | Reset     | Changing it    |
| ------ | --------- | -------------- |
| filter | clears it | goes to page 1 |
| view   | keeps it  | goes to page 1 |
| record | closes it | keeps the page |

| Kind                                      | State type                                                                                            | Default              | Role   | Reading                                                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------- | ------ | ------------------------------------------------------------------------------------------------------------ |
| `text({ max })`                           | `string`                                                                                              | `''`                 | filter | trimmed, then cut at `max`; empty reads as the default                                                       |
| `oneOf(values, { default? })`             | the literal union, with `\| null` when there is no `default`                                          | `default`, or `null` | filter | a value not in `values` reads as the default                                                                 |
| `listOf(values)`                          | an array of the literal union                                                                         | `[]`                 | filter | merged across repeated keys and commas, deduplicated, ordered as `values` lists them, unknown values dropped |
| `sortOf(columns, { default?, several? })` | `` `${'-' \| ''}${Column}` ``, or an array of it with `several`; `\| null` when there is no `default` | `default`, or `null` | view   | a column not in `columns` reads as the default; with `several`, a column named twice keeps its first place   |
| `paging({ sizes, default })`              | `page: number`, `size` as the union of `sizes`                                                        | `1`, `default`       | view   | a page that is not an integer from 1 to 1,000,000 reads as 1; a size not in `sizes` reads as `default`       |
| `paging({ size })`                        | `page: number`                                                                                        | `1`                  | view   | as above, and no `size` key                                                                                  |
| `record(isId, { also? })`                 | the id type `isId` guards, or a value of `also`, or `null`                                            | `null`               | record | a value `isId` rejects and `also` does not list reads as `null`                                              |
| `flag(word)`                              | `boolean`                                                                                             | `false`              | filter | the key holding `word` reads as `true`, anything else as `false`                                             |
| `day()`                                   | `string \| null`, a `YYYY-MM-DD` day                                                                  | `null`               | filter | a day that does not exist, such as `2026-02-30`, reads as `null`                                             |
| `numeric({ min, max, integer? })`         | `number \| null`                                                                                      | `null`               | filter | a value that is not a number reads as `null`; a number outside `min`..`max` is clamped to the nearer bound   |

Each kind takes `{ role }` to override its role. `/search` declares `q: text({ role: 'view', max: 200 })`,
because clearing its facets keeps the term typed.

Every text and number declares its bound, because the URL is whatever someone typed. `text` requires
`max` and `numeric` requires `min` and `max`. A list is bounded by its `values`, and a sort with
`several` by its `columns`.

`flag(word)` writes the word the control is labelled with, not a boolean. `/search` already writes
`open=now`, and `flag('now')` keeps that spelling.

`day()` holds a calendar day as a string, not a `Date`. `new Date('2026-02-03')` is UTC midnight, and
formatted in any zone behind UTC it reads as 2 February. A screen that needs a `Date` for a picker
converts at the picker, in the viewer's zone passed at that call.

`isId` is a type guard, `(value: string) => value is Id`, and the screen passes its own: travel's
type-id prefix check. The package imports no id codec. The state then holds `Id | Also | null`, so a
place id and `'new'` stay distinct types where `string | 'new'` would collapse to `string`.

Record keys on one route exclude each other. `/moderation` opens a post as `post=` and a comment as
`comment=`, and only one sheet is open at a time. The state type holds that: with record keys `post` and
`comment`, it admits `{ post: PostId; comment: null }`, `{ post: null; comment: CommentId }` and both
`null`, and not both set. `build` setting one record key clears the others, and `read` meeting several
keeps the one declared first.

`defineSearch` infers the state type from the declarations:

```ts
type PlacesState = SearchState<typeof placesRoute>;
// { q: string; status: PlaceStatus | null; region: string; sort: PlaceSort; page: number;
//   size: 10 | 20 | 50; place: PlaceId | 'new' | null }
```

## `read`

`read` takes the four shapes a screen holds its search params in: the record a Next.js page receives,
`URLSearchParams`, `URL` and a query string. It takes no promise, so the page awaits before calling it,
which keeps `read` synchronous for the client component that holds `useSearchParams()`. It does no I/O.

`read` never throws. A missing key, an unreadable value or a parser that throws reads as the key's
default.

| Input                              | Read                                         |
| ---------------------------------- | -------------------------------------------- |
| a key repeated, for `listOf`       | every value, merged                          |
| a key repeated, for any other kind | the first value that reads                   |
| several record keys                | the one declared first                       |
| a key the route does not declare   | left out of `state`, kept in `canonicalHref` |

It answers:

- `state`, every declared key normalised and none `undefined`.
- `canonicalHref`, the href of `state` with the keys the route does not declare kept after it, in the
  order they arrived. Campaign keys such as `utm_*` and `gclid` survive a redirect to it.
- `repeated`, true when a declared key arrived more than once.

```ts
const { state, canonicalHref, repeated } = placesRoute.read(await searchParams);
if (repeated) redirect(canonicalHref);
```

A page redirects on `repeated` alone. A URL that spells a default, writes `%2C` or carries spaces reads
correctly and stays as it is, so no ordinary link costs the reader a redirect.

A screen that takes a credential in its query, such as a password reset `token` or an OAuth `code`, does
not declare it with `defineSearch` and does not redirect to `canonicalHref`. A credential written into a
URL a second time is a second copy in the history and the logs.

## `build` and `reset`

`build(state)` writes:

- declared keys only, in declaration order, with `paging` writing `page` then `size`;
- no key whose value is its default, and no `?` when nothing is left;
- several values as one key with a raw comma, `type=post,comment`;
- a space as `+`;
- a path with no origin.

`changes` is a partial state in which `null` means the default, and for a record key, closed. A key or a
value the route does not declare is a compile error. `build` normalises each value as `read` does:
`{ q: '  hoi  ' }` writes `q=hoi`, `{ page: 0 }` writes no page.

A filter or view key whose value actually changes sends the reader to page 1, unless `changes` names a
page. Pressing the chip that is already selected keeps the page. A record key keeps the page.

```ts
// state: { q: 'hoi', status: null, region: '', sort: 'place', page: 5, size: 50, place: null }
build(state, { status: 'draft' }); // /places?q=hoi&status=draft&sort=place&size=50
build(state, { sort: 'place' }); // /places?q=hoi&sort=place&page=5&size=50
build(state, { place: 'place_01k' }); // /places?q=hoi&sort=place&page=5&size=50&place=place_01k
build(state, { status: 'draft', page: 3 }); // /places?q=hoi&status=draft&sort=place&page=3&size=50
```

`reset(state)` clears every filter, keeps every view key, closes every record and goes to page 1:

```ts
// state: { q: 'hoi', status: 'draft', region: '', sort: 'place', page: 5, size: 50, place: 'place_01k' }
reset(state); // /places?sort=place&size=50
```

A screen whose clearing differs from the roles writes it with `build`. `/moderation` clears `type` when
its tab changes and keeps `size`, which is `build(state, { status: 'appealed', type: [] })`.

## Forms and pages

`fromForm(formData)` reads only what the form holds, which is what a browser sends on a GET submit before
the page hydrates, so the two paths name the same URL. It applies the rules of `read`, so a checkbox per
value merges into one key, and it always answers page 1. `fromForm` ignores a field the route does not
declare, such as a named submit button.

`carried(state, { except })` answers every key whose value differs from its default, written as `build`
writes it, as `[name, value]` pairs. It always leaves out `page`, because a submit goes to page 1, and
every record key, because a filter change closes the sheet. `except` leaves out the keys the form
already holds.

```tsx
<form
  method="get"
  action={placesRoute.build()}
  onSubmit={(event) => {
    event.preventDefault();
    router.push(placesRoute.fromForm(new FormData(event.currentTarget)));
  }}
>
  <input type="search" name="q" defaultValue={state.q} />
  {placesRoute.carried(state, { except: ['q'] }).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ))}
  <button type="submit">Filter</button>
</form>
```

`lastPage(state, total)` answers `max(1, ceil(total / size))`, with the fixed size where `paging` fixes
one. It exists only on a route that declares `paging`:

```ts
const last = placesRoute.lastPage(state, list.total);
if (state.page > last) redirect(placesRoute.build(state, { page: last }));
```

`isFiltered(state)` answers whether any filter key differs from its default, which decides whether a
screen shows its Reset link.

## Built on nuqs

`nuqs/server` 2.10.1 parses and serialises each value, and `routing` adds what nuqs does not do. Each
kind is a nuqs parser carrying its role, and all of them live in one module, `src/search/keys.ts`.
`defineSearch` builds one `createLoader` and one `createSerializer` per route.

| nuqs does                                                                                                                  | `routing` adds                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| parse a string, a literal, an integer, a float (`parseAsString`, `parseAsStringLiteral`, `parseAsInteger`, `parseAsFloat`) | trim and cut text, bound a page, clamp a number, check a calendar day, match a flag's word (`createParser`) |
| hand a parser every value of a key (`createMultiParser`)                                                                   | merge, deduplicate and order a list inside that parser, and write it back as one comma key                  |
| leave a default out of the URL (`clearOnDefault`, on by default)                                                           | roles, page reset, Reset, record exclusion                                                                  |
| keep the keys already in a base the serializer is given                                                                    | `canonicalHref`, which serialises `state` onto a base holding only the undeclared keys                      |
| reorder the written keys (`processUrlSearchParams`)                                                                        | the declaration order it is given                                                                           |
| encode a value, leaving a comma raw                                                                                        | `repeated`                                                                                                  |
|                                                                                                                            | the inferred state type and the typed `changes`                                                             |

Running nuqs 2.10.1 showed three things the design depends on:

- A single-value parser given `type=post&type=comment` reads `post` alone, and `parseAsArrayOf` neither
  deduplicates nor orders. `parseAsNativeArrayOf` reads every value but writes the key once per value,
  which is the spelling the URL must not have. So `listOf` is a `createMultiParser`. Given
  `?type=comment&type=post,post,zzz` it reads `['post', 'comment']`, and given `['post', 'comment']`
  the serializer writes `type=post,comment`.
- `parseAsInteger` reads `page=-5` as `-5`, so `page` and `numeric` check their range in their own
  `createParser`.
- The default loader, with `strict` off, answers a parser's `null` as the default instead of throwing.
  `read` keeps `strict` off because it never throws.

Each place `routing` departs from what the nuqs docs show carries a comment at that line saying why: no
promise taken by `read`, `day()` instead of `parseAsIsoDate`, and `listOf` instead of
`parseAsArrayOf` or `parseAsNativeArrayOf`.

nuqs is a runtime dependency of `routing`. `routing` builds its own parsers, loader and serializer, and
no nuqs value crosses into or out of the package, so an app never shares a nuqs instance with it.
`nuqs/server` imports React, so React is a peer of `routing`, the one an app already renders with. A
consumer that imports only the root entry loads neither. Today the subpath's consumers would be
travel's web-app and back-office-app, and marketing-site and classify's web-app import the root alone.

## Out of scope

- A hook that reads the URL in the browser (`./next` or `./react`). No screen needs one. Five read on
  the server, and `/lost-documents` reads after hydration with `read(useSearchParams())`.
- Binding a route to a permit list, `toQuery(state)`, and checking the offered sizes against the
  permit's maximum. That is the second part of #9.
- Which control writes the URL and how: a GET form, a link, push or replace, a navigation tab as a link.
- A key holding several record ids. No screen has one.
- Moving travel's six screens onto `defineSearch`, and anything a screen keeps for itself: `-match` only
  with a term on `/search`, `type` only on the Open tab of `/moderation`, the upper-cased two-letter
  `nationality` on `/lost-documents`.

## Testing

Every function here is pure, so every spec is a unit spec beside its module under `src/search/`, written
before the code it covers.

| Spec                                              | Covers                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read.spec.ts`                                    | each kind's default, unknown value, bound, clamp, trim, cut, merge, order; `repeated`; undeclared keys in `canonicalHref`; record exclusion; the four input shapes; a parser that throws                                                                                                                                               |
| `build.spec.ts`                                   | key order, defaults left out, raw comma, `+`; page reset only on a real change; a record keeps the page and clears the other records; `changes` normalised; a dynamic route                                                                                                                                                            |
| `read-build.spec.ts`                              | `read(build(s)).state` equals `s` for every `s` that `read` answered, covering a `listOf` with several values, text with a space, a `record` holding an `also` value, a `sortOf` with `several`, and a dynamic route                                                                                                                   |
| `reset.spec.ts`, `form.spec.ts`, `paging.spec.ts` | `reset`, `isFiltered`, `fromForm`, `carried`, `lastPage`                                                                                                                                                                                                                                                                               |
| `define-search.types.spec.ts`                     | the inferred state, including record exclusion and `Id \| Also`; `@ts-expect-error` on a wrong key, a wrong value, a `text` without `max` and `lastPage` without `paging`. The `typecheck` target reads it, as it reads `packages/db/src/utils/*.types.spec.ts`, and like them it holds one runtime case so the test run finds a suite |
| `src/index.spec.ts`                               | the root entry imports with `nuqs/server` mocked to throw, which pins that `.` never loads nuqs. `packages/realtime/src/index.spec.ts` is the precedent for a spec on a root entry                                                                                                                                                     |

## Release

- `package.json` gains `"./search"` in `exports`, with `types` resolving `./dist/search/index.d.ts` and
  `import` and `default` resolving `./dist/search/index.js`. It gains `"nuqs": "^2.10.1"` in
  `dependencies` and `"react": "^19.0.0"` in `peerDependencies`, the range `realtime-client` declares.
- `sideEffects: false` stays only if the module-scope grep over the built `dist/search/` prints nothing.
- Adding nuqs changes `pnpm-lock.yaml`, and a release-triggering commit that touches a file outside
  every project is attributed to every package. A `chore` commit of its own adds nuqs, ahead of the
  code, and every `feat(routing)` commit stays inside `packages/routing/`.
- `nx release --projects=@zeroxsolutions/routing` derives the version.
- The README gains one quickstart example for `./search` and restates no signature. Whoever cuts the
  release compiles and runs that example by hand first, because no target runs it.
