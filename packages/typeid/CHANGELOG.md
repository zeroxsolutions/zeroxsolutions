## 0.4.4 (2026-10-16)

### 🩹 Fixes

- **typeid:** report a wrong prefix once, not twice ([c303244](https://github.com/zeroxsolutions/zeroxsolutions/commit/c303244))

### ❤️ Thank You

- Claude Opus 5.5
- luongvantuit

## 0.4.3 (2026-09-16)

This was a version bump only for @zeroxsolutions/typeid to align it with other projects, there were no code changes.

## 0.4.2 (2026-09-07)

This was a version bump only for @zeroxsolutions/typeid to align it with other projects, there were no code changes.

## 0.4.1 (2026-08-29)

This was a version bump only for @zeroxsolutions/typeid to align it with other projects, there were no code changes.

## 0.4.0 (2026-08-28)

### 💅 Refactors

- ⚠️  **typeid:** drop the type-to-prefix registry ([9b4fc72](https://github.com/zeroxsolutions/zeroxsolutions/commit/9b4fc72))
- state an explicit return type on every function ([8ee4264](https://github.com/zeroxsolutions/zeroxsolutions/commit/8ee4264))

### ⚠️  Breaking Changes

- **typeid:** drop the type-to-prefix registry  ([9b4fc72](https://github.com/zeroxsolutions/zeroxsolutions/commit/9b4fc72))
  `createTypeIdRegistry` and `TypeIdRegistry` are removed.
  Declare the boundary on the field with `z.uuid().typeid(prefix)` and encode the
  payload with `z.encode(schema, row)`.

### ❤️ Thank You

- Lương Văn Tú

## 0.3.0 (2026-08-17)

This was a version bump only for @zeroxsolutions/typeid to align it with other projects, there were no code changes.

## 0.2.1 (2026-08-17)

This was a version bump only for @zeroxsolutions/typeid to align it with other projects, there were no code changes.

## 0.2.0 (2026-08-17)

### 🚀 Features

- ⚠️  **typeid:** install .typeid() on z.uuid() as the one zod surface ([9fab107](https://github.com/zeroxsolutions/zeroxsolutions/commit/9fab107))

### ⚠️  Breaking Changes

- **typeid:** install .typeid() on z.uuid() as the one zod surface  ([9fab107](https://github.com/zeroxsolutions/zeroxsolutions/commit/9fab107))
  `typeIdCodec` and `typeIdSchema` are no longer exported from
  `@zeroxsolutions/typeid/zod`; use `z.uuid().typeid(prefix)`. No project in the
  org referenced either name.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.1.1 (2026-08-07)

This was a version bump only for @zeroxsolutions/typeid to align it with other projects, there were no code changes.

## 0.1.0 (2026-07-18)

### 🚀 Features

- **typeid:** add TypeID codec toolkit ([b03e169](https://github.com/zeroxsolutions/zeroxsolutions/commit/b03e169))

### ❤️ Thank You

- Claude Opus 4.8 (1M context)
- Lương Văn Tú