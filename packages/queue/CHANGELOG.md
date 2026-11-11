## 0.1.1 (2026-11-11)

### 🚀 Features

- **queue:** open a span for each message sent or processed ([fcca893](https://github.com/zeroxsolutions/zeroxsolutions/commit/fcca893))

### ❤️ Thank You

- luongvantuit

## 0.1.0 (2026-09-13)

### 🚀 Features

- ⚠️ **queue:** hand the failure hook its stage and the decoded body ([d57c996](https://github.com/zeroxsolutions/zeroxsolutions/commit/d57c996))

### ⚠️ Breaking Changes

- **queue:** hand the failure hook its stage and the decoded body ([d57c996](https://github.com/zeroxsolutions/zeroxsolutions/commit/d57c996))
  IQueueHandler.failed receives a QueueFailure<Body> -
  { stage: 'decoding', error } or { stage: 'handling', body, error } - in
  place of the thrown value.

### ❤️ Thank You

- Claude Sonnet 5
- Lương Văn Tú

## 0.0.2 (2026-09-12)

### 🚀 Features

- **queue:** add the queue seam, its consumer and its Cloudflare adapter ([d09ae7c](https://github.com/zeroxsolutions/zeroxsolutions/commit/d09ae7c))

### ❤️ Thank You

- Claude Opus 5 (1M context)
- Lương Văn Tú
