## 0.2.4 (2026-09-13)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.2.3 (2026-09-13)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.2.2 (2026-09-13)

### 🧱 Updated Dependencies

- Updated @zeroxsolutions/response to 0.11.2
- Updated @zeroxsolutions/jsonapi to 0.10.2

## 0.2.1 (2026-09-07)

Repackaged only, no source change: the previous tarball still carried the pre-flatten `dist/hono/http/` and `dist/hono/jsonapi/` tree, which `tsc --build` leaves behind when a source file is renamed away. 48 entries down to 21.

## 0.2.0 (2026-09-07)

### 🚀 Features

- ⚠️  **server,jsonapi:** one surface, one error-code vocabulary ([32b4aed](https://github.com/zeroxsolutions/zeroxsolutions/commit/32b4aed))

### ⚠️  Breaking Changes

- **server,jsonapi:** one surface, one error-code vocabulary  ([32b4aed](https://github.com/zeroxsolutions/zeroxsolutions/commit/32b4aed))
  createErrorHandler, createValidationHook and
  jsonApiContentNegotiation take a required `namespace`; negotiateJsonApi takes it
  as a third argument. Codes these mint are now `<namespace>.<name>`.

### ❤️ Thank You

- Lương Văn Tú

## 0.1.0 (2026-09-07)

### 💅 Refactors

- ⚠️  **query,response,server:** one wire spelling, flat exports ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))

### ⚠️  Breaking Changes

- **query,response,server:** one wire spelling, flat exports  ([5c57b3a](https://github.com/zeroxsolutions/zeroxsolutions/commit/5c57b3a))
  `@zeroxsolutions/response/http`, `@zeroxsolutions/query/http`
  and `@zeroxsolutions/server/hono/http` are gone, and the surviving `/jsonapi`
  and `/hono` subpaths move to the package root. Every import drops its subpath.

### ❤️ Thank You

- Lương Văn Tú

## 0.0.3 (2026-09-07)

This was a version bump only for @zeroxsolutions/server to align it with other projects, there were no code changes.

## 0.0.2 (2026-09-07)

### 🚀 Features

- **server:** add the package holding every house Hono handler ([2b1f05d](https://github.com/zeroxsolutions/zeroxsolutions/commit/2b1f05d))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú