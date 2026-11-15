## 0.7.6 (2026-11-15)

### 🚀 Features

- **query:** read the page offset back off a pagination link ([82fa843](https://github.com/zeroxsolutions/zeroxsolutions/commit/82fa843))

### ❤️ Thank You

- Lương Văn Tú

## 0.7.5 (2026-10-21)

### 🚀 Features

- **query:** read a relationship filter's id through a given type ([16f826e](https://github.com/zeroxsolutions/zeroxsolutions/commit/16f826e))

### 🩹 Fixes

- **query:** render a forwarded query under any collection permit list ([5f4c963](https://github.com/zeroxsolutions/zeroxsolutions/commit/5f4c963))

### ❤️ Thank You

- luongvantuit

## 0.7.4 (2026-10-18)

### 🚀 Features

- **query:** carry the read a computed field needs and the relations a read walks ([e6014d8](https://github.com/zeroxsolutions/zeroxsolutions/commit/e6014d8))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú

## 0.7.3 (2026-10-04)

### 🚀 Features

- **query:** let a permit list name a path past three segments ([4d56ce7](https://github.com/zeroxsolutions/zeroxsolutions/commit/4d56ce7))

### ❤️ Thank You

- Claude Opus 5.5
- luongvantuit

## 0.7.2 (2026-10-03)

### 🚀 Features

- **query:** export the page size cap a permit list defaults to ([9ddcc87](https://github.com/zeroxsolutions/zeroxsolutions/commit/9ddcc87))

### ❤️ Thank You

- Claude Opus 5.5
- luongvantuit

## 0.7.1 (2026-09-29)

### 🩹 Fixes

- **query:** let a consumer's declaration emit name a declared filter ([186d806](https://github.com/zeroxsolutions/zeroxsolutions/commit/186d806))

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.7.0 (2026-09-28)

### 🚀 Features

- ⚠️ **query:** declare relationship and schema filters via permitsFor ([a113b29](https://github.com/zeroxsolutions/zeroxsolutions/commit/a113b29))
- **query:** render an in as the shorthand comma list ([8c93a2a](https://github.com/zeroxsolutions/zeroxsolutions/commit/8c93a2a))
- **query:** declare the shorthand key of a name granting in ([e15cef8](https://github.com/zeroxsolutions/zeroxsolutions/commit/e15cef8))
- ⚠️ **query:** read a shorthand comma list as in ([67b8dd7](https://github.com/zeroxsolutions/zeroxsolutions/commit/67b8dd7))

### 🩹 Fixes

- ⚠️ **query:** build pagination links from the request as sent ([8f21630](https://github.com/zeroxsolutions/zeroxsolutions/commit/8f21630))
- ⚠️ **query:** name the filter key a refusal comes from ([237c586](https://github.com/zeroxsolutions/zeroxsolutions/commit/237c586))
- ⚠️ **query:** refuse include and sort where the endpoint supports neither ([c99df3e](https://github.com/zeroxsolutions/zeroxsolutions/commit/c99df3e))
- ⚠️ **query:** refuse a page member or value the strategy cannot read ([bbba4ca](https://github.com/zeroxsolutions/zeroxsolutions/commit/bbba4ca))

### ⚠️ Breaking Changes

- **query:** declare relationship and schema filters via permitsFor ([a113b29](https://github.com/zeroxsolutions/zeroxsolutions/commit/a113b29))
  collectionQuerySchema no longer compiles over a hand-written filterable; declare it with permitsFor(...).filter or .relationship.
- **query:** build pagination links from the request as sent ([8f21630](https://github.com/zeroxsolutions/zeroxsolutions/commit/8f21630))
  collectionLinks takes the received query parameters and the page used, instead of a query object.
- **query:** read a shorthand comma list as in ([67b8dd7](https://github.com/zeroxsolutions/zeroxsolutions/commit/67b8dd7))
  filter[<name>]=a,b reads as in; an equals-only name
  refuses it, and a literal comma goes in the long form.
- **query:** name the filter key a refusal comes from ([237c586](https://github.com/zeroxsolutions/zeroxsolutions/commit/237c586))
  QueryNotPermitted.parameter names filter[<name>] or
  filter[<label>] instead of filter.
- **query:** refuse include and sort where the endpoint supports neither ([c99df3e](https://github.com/zeroxsolutions/zeroxsolutions/commit/c99df3e))
  an include or sort key, even empty, answers
  QueryNotPermitted on an endpoint that permits none.
- **query:** refuse a page member or value the strategy cannot read ([bbba4ca](https://github.com/zeroxsolutions/zeroxsolutions/commit/bbba4ca))
  page members other than offset and limit, a bare
  filter, and a page value that is not a whole number in range answer
  QueryNotPermitted instead of the default.

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Lương Văn Tú

## 0.6.0 (2026-09-27)

### 🚀 Features

- ⚠️ **query:** declare one query key per permitted name, and enumerate them ([998191f](https://github.com/zeroxsolutions/zeroxsolutions/commit/998191f))
- ⚠️ **query:** build a client query against the permit list it is written for ([5a1e712](https://github.com/zeroxsolutions/zeroxsolutions/commit/5a1e712))
- ⚠️ **query:** render a root equals condition in the filter shorthand ([1d0377c](https://github.com/zeroxsolutions/zeroxsolutions/commit/1d0377c))
- **query:** type the query a client writes off the permit list ([117dbd8](https://github.com/zeroxsolutions/zeroxsolutions/commit/117dbd8))
- **query:** refuse a filter or an order missing the sibling it requires ([2bf57c1](https://github.com/zeroxsolutions/zeroxsolutions/commit/2bf57c1))
- **query:** declare filter and sort names as paths off the published attributes ([be87ca6](https://github.com/zeroxsolutions/zeroxsolutions/commit/be87ca6))

### 🩹 Fixes

- **query:** read a branded filter value as plain wire text ([a2b8abf](https://github.com/zeroxsolutions/zeroxsolutions/commit/a2b8abf))
- ⚠️ **query:** keep permit paths and wire literals typed in the schema ([5733bb1](https://github.com/zeroxsolutions/zeroxsolutions/commit/5733bb1))

### ⚠️ Breaking Changes

- **query:** keep permit paths and wire literals typed in the schema ([5733bb1](https://github.com/zeroxsolutions/zeroxsolutions/commit/5733bb1))
  renderCollectionQuery now takes a query typed by a
  permit list. A forwarded guarded resource query must name P explicitly:
  `renderCollectionQuery<typeof permits>(guardResourceQuery(q, permits))`.
  A permit list not declared `as const` makes every name permissive. One
  annotated with the wide CollectionQueryPermits refuses the forwarded arm.
  BREAKING CHANGE: collectionLinks now writes self/first/prev/next/last
  with the shorthand for a root equals too.
  BREAKING CHANGE: the schema pipe's first stage is now a ZodType, not a
  ZodObject, so `.in.shape` and `.in.extend` are gone.
  BREAKING CHANGE: permitsFor throws at declaration on a filter path whose
  value no query-string text can spell (a date, a bigint, a symbol), and
  collectionQuerySchema types no long-form filter key for a permit list
  that grants no filter.
- **query:** declare one query key per permitted name, and enumerate them ([998191f](https://github.com/zeroxsolutions/zeroxsolutions/commit/998191f))
  collectionQuerySchema and resourceQuerySchema declare their
  input as the permitted keys; a hand-built query naming an undeclared key no
  longer compiles. collectionQuery returns CollectionQueryInput<P> rather than
  Record<string, string>.
- **query:** build a client query against the permit list it is written for ([5a1e712](https://github.com/zeroxsolutions/zeroxsolutions/commit/5a1e712))
  renderCollectionQuery takes a query typed by a permit list and
  no longer accepts bare strings.
- **query:** render a root equals condition in the filter shorthand ([1d0377c](https://github.com/zeroxsolutions/zeroxsolutions/commit/1d0377c))
  renderCollectionQuery writes filter[<path>]=<value> for a root
  equals condition instead of the long form. Both parse to the same tree.

### ❤️ Thank You

- Claude Opus 5.5 (1M context)
- Claude Sonnet 5
- Lương Văn Tú

## 0.5.1 (2026-09-13)

This was a version bump only for @zeroxsolutions/query to align it with other projects, there were no code changes.

## 0.5.0 (2026-09-13)

### 🚀 Features

- ⚠️ **query:** answer every permitted fieldset and type the guarded query ([86e1774](https://github.com/zeroxsolutions/zeroxsolutions/commit/86e1774))

### ⚠️ Breaking Changes

- **query:** answer every permitted fieldset and type the guarded query ([86e1774](https://github.com/zeroxsolutions/zeroxsolutions/commit/86e1774))
  a type the query names no fieldset for is answered with its
  permitted list instead of being left out of `fields`.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.4.1 (2026-09-07)

Repackaged only, no source change: the previous tarball still carried the pre-flatten `dist/lib/`, `dist/wire/` and `dist/http/` tree, which `tsc --build` leaves behind when a source file is renamed away. 165 entries down to 39.

## 0.4.0 (2026-09-07)

### 💅 Refactors

- ⚠️ **query,response:** drop the seams the second spelling paid for ([40f1bca](https://github.com/zeroxsolutions/zeroxsolutions/commit/40f1bca))

### ⚠️ Breaking Changes

- **query,response:** drop the seams the second spelling paid for ([40f1bca](https://github.com/zeroxsolutions/zeroxsolutions/commit/40f1bca))
  @zeroxsolutions/query no longer exports CollectionQueryParser,
  CollectionQueryRenderer, collectionLinksWith, collectionQueryParser, parseSort,
  parseFields, parseInclude or parsePagination. collectionLinks and
  parseCollectionQuery / parseResourceQuery replace them. No in-house repo
  imported any of the eight, but the caret range would otherwise carry the
  removal into one as a patch.

### ❤️ Thank You

- Lương Văn Tú

## 0.3.0 (2026-09-07)

### 💅 Refactors

- ⚠️ **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))

### ⚠️ Breaking Changes

- **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))
  `@zeroxsolutions/response/http`, `@zeroxsolutions/query/http`
  and `@zeroxsolutions/server/hono/http` are gone, and the surviving `/jsonapi`
  and `/hono` subpaths move to the package root. Every import drops its subpath.

### ❤️ Thank You

- Lương Văn Tú

## 0.2.5 (2026-09-07)

### 💅 Refactors

- **query:** lift the published entry points out of lib/ ([cc815ae](https://github.com/zeroxsolutions/zeroxsolutions/commit/cc815ae))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.2.4 (2026-09-03)

### 🩹 Fixes

- **query:** tell an unsent include apart from an empty one ([85e7c7e](https://github.com/zeroxsolutions/zeroxsolutions/commit/85e7c7e))

### ❤️ Thank You

- Lương Văn Tú

## 0.2.3 (2026-09-03)

### 🚀 Features

- **query:** declare a read-one query in both spellings ([ece3b6e](https://github.com/zeroxsolutions/zeroxsolutions/commit/ece3b6e))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.2.2 (2026-09-02)

### 🚀 Features

- **query:** build a collection's pagination links from the query that produced it ([b6898dc](https://github.com/zeroxsolutions/zeroxsolutions/commit/b6898dc))

### ❤️ Thank You

- Lương Văn Tú

## 0.2.1 (2026-08-29)

### 💅 Refactors

- state an explicit return type on every function ([8ee4264](https://github.com/zeroxsolutions/zeroxsolutions/commit/8ee4264))

### ❤️ Thank You

- Lương Văn Tú

## 0.2.0 (2026-08-28)

This was a version bump only for @zeroxsolutions/query to align it with other projects, there were no code changes.

## 0.1.0 (2026-08-16)

This was a version bump only for @zeroxsolutions/query to align it with other projects, there were no code changes.
