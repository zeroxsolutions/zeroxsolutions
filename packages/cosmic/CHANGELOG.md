## 0.3.5 (2026-11-11)

This was a version bump only for @zeroxsolutions/cosmic to align it with other projects, there were no code changes.

## 0.3.4 (2026-09-16)

This was a version bump only for @zeroxsolutions/cosmic to align it with other projects, there were no code changes.

## 0.3.3 (2026-09-04)

### 🩹 Fixes

- **cosmic:** hand the aggregate callback the repository the lookup returned ([2cc550a](https://github.com/zeroxsolutions/zeroxsolutions/commit/2cc550a))

### ❤️ Thank You

- Lương Văn Tú

## 0.3.2 (2026-09-04)

### 🚀 Features

- **cosmic:** own the save-then-stage ordering in one composition ([9287b68](https://github.com/zeroxsolutions/zeroxsolutions/commit/9287b68))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.3.1 (2026-08-29)

This was a version bump only for @zeroxsolutions/cosmic to align it with other projects, there were no code changes.

## 0.3.0 (2026-08-28)

### 💅 Refactors

- ⚠️ **cosmic:** drop the Brand type ([ebe6764](https://github.com/zeroxsolutions/zeroxsolutions/commit/ebe6764))
- state an explicit return type on every function ([8ee4264](https://github.com/zeroxsolutions/zeroxsolutions/commit/8ee4264))

### ⚠️ Breaking Changes

- **cosmic:** drop the Brand type ([ebe6764](https://github.com/zeroxsolutions/zeroxsolutions/commit/ebe6764))
  the Brand type is no longer exported. Declare an id as
  `z.uuid().brand<'XId'>()` and infer its type from that schema.

### ❤️ Thank You

- Lương Văn Tú

## 0.2.1 (2026-08-28)

This was a version bump only for @zeroxsolutions/cosmic to align it with other projects, there were no code changes.

## 0.2.0 (2026-08-14)

### 🩹 Fixes

- ⚠️ **cosmic:** name an empty handler family instead of wiring a bus to nothing ([296f5bd](https://github.com/zeroxsolutions/zeroxsolutions/commit/296f5bd))

### ⚠️ Breaking Changes

- **cosmic:** name an empty handler family instead of wiring a bus to nothing ([296f5bd](https://github.com/zeroxsolutions/zeroxsolutions/commit/296f5bd))
  naming a token with no registration now throws instead of wiring an empty
  family. A context that named a family it does not have must drop that token.

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.1.3 (2026-08-14)

### 🚀 Features

- **cosmic:** ship the composition root, wiring both handler families from one call ([fcb4313](https://github.com/zeroxsolutions/zeroxsolutions/commit/fcb4313))

### 🩹 Fixes

- **cosmic:** type bootstrap against tsyringe instead of a structural stand-in ([ca0263a](https://github.com/zeroxsolutions/zeroxsolutions/commit/ca0263a))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.1.2 (2026-08-14)

### 🚀 Features

- **cosmic:** ship the handler and outbox-writer ports ([0b03332](https://github.com/zeroxsolutions/zeroxsolutions/commit/0b03332))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú

## 0.1.1 (2026-08-07)

This was a version bump only for @zeroxsolutions/cosmic to align it with other projects, there were no code changes.

## 0.1.0 (2026-07-08)

This was a version bump only for @zeroxsolutions/cosmic to align it with other projects, there were no code changes.

## 0.0.2 (2026-07-07)

### 🚀 Features

- **cosmic:** add the Cosmic Python domain toolkit ([8e57a35](https://github.com/zeroxsolutions/zeroxsolutions/commit/8e57a35))

### ❤️ Thank You

- Claude Opus 4.8 (1M context)
- Lương Văn Tú
