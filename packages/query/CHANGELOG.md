## 0.5.1 (2026-09-13)

This was a version bump only for @zeroxsolutions/query to align it with other projects, there were no code changes.

## 0.5.0 (2026-09-13)

### 🚀 Features

- ⚠️  **query:** answer every permitted fieldset and type the guarded query ([86e1774](https://github.com/zeroxsolutions/zeroxsolutions/commit/86e1774))

### ⚠️  Breaking Changes

- **query:** answer every permitted fieldset and type the guarded query  ([86e1774](https://github.com/zeroxsolutions/zeroxsolutions/commit/86e1774))
  a type the query names no fieldset for is answered with its
  permitted list instead of being left out of `fields`.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.4.1 (2026-09-07)

Repackaged only, no source change: the previous tarball still carried the pre-flatten `dist/lib/`, `dist/wire/` and `dist/http/` tree, which `tsc --build` leaves behind when a source file is renamed away. 165 entries down to 39.

## 0.4.0 (2026-09-07)

### 💅 Refactors

- ⚠️  **query,response:** drop the seams the second spelling paid for ([40f1bca](https://github.com/zeroxsolutions/zeroxsolutions/commit/40f1bca))

### ⚠️  Breaking Changes

- **query,response:** drop the seams the second spelling paid for  ([40f1bca](https://github.com/zeroxsolutions/zeroxsolutions/commit/40f1bca))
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

- ⚠️  **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))

### ⚠️  Breaking Changes

- **query,response,server:** one wire spelling, flat exports  ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))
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