## 0.2.0 (2026-10-12)

### 🚀 Features

- **template:** check a renderer's blocks in every region ([b574eb8](https://github.com/zeroxsolutions/zeroxsolutions/commit/b574eb8))
- **template:** draw footer text small and muted, as the footer lines are ([e5996f0](https://github.com/zeroxsolutions/zeroxsolutions/commit/e5996f0))
- ⚠️  **template:** render a header and a footer region around the body ([118a4c8](https://github.com/zeroxsolutions/zeroxsolutions/commit/118a4c8))

### 🩹 Fixes

- **template:** render a malformed region as empty instead of throwing ([b6553b0](https://github.com/zeroxsolutions/zeroxsolutions/commit/b6553b0))
- **template:** drop an empty body from the default layout's text arm ([6532cb4](https://github.com/zeroxsolutions/zeroxsolutions/commit/6532cb4))

### ⚠️  Breaking Changes

- **template:** render a header and a footer region around the body  ([118a4c8](https://github.com/zeroxsolutions/zeroxsolutions/commit/118a4c8))
  `LayoutInput` gains a required `regions`, and `RenderContext` a
  required `region`. Code that builds either one must add it. A custom `EmailLayout`
  draws no region blocks until it reads `regions`. A render with no regions answers
  the same mail as before.
- **template:** document the per-region text-empty report ([ed16045](https://github.com/zeroxsolutions/zeroxsolutions/commit/ed16045))
  `checkEmailRenderer` reports `text-empty` per region for a layout that does not draw regions.

### ❤️ Thank You

- Claude Opus 5.5
- luongvantuit

## 0.1.2 (2026-10-06)

### 🚀 Features

- **template:** mute a paragraph through its tone ([f769b74](https://github.com/zeroxsolutions/zeroxsolutions/commit/f769b74))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú

## 0.1.1 (2026-10-06)

### 🩹 Fixes

- **template:** fill a phone's screen with the default mail layout ([#30](https://github.com/zeroxsolutions/zeroxsolutions/pull/30))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú @luongvantuit

## 0.1.0 (2026-10-05)

### 🚀 Features

- **template:** check a composed email renderer against the rules a block cannot break ([59331f6](https://github.com/zeroxsolutions/zeroxsolutions/commit/59331f6))
- **template:** compose an email renderer from a theme, overrides, a layout and extra types ([9cd1df8](https://github.com/zeroxsolutions/zeroxsolutions/commit/9cd1df8))
- **template:** draw the eight default blocks from the design system's tokens ([a29d62a](https://github.com/zeroxsolutions/zeroxsolutions/commit/a29d62a))
- **template:** add the email theme and the context every block renders through ([0fc3ff7](https://github.com/zeroxsolutions/zeroxsolutions/commit/0fc3ff7))
- **template:** render an sms template and measure what it costs ([36ccffb](https://github.com/zeroxsolutions/zeroxsolutions/commit/36ccffb))
- **template:** add the package and the token grammar every channel shares ([89e08c4](https://github.com/zeroxsolutions/zeroxsolutions/commit/89e08c4))

### 🩹 Fixes

- **template:** escape authored text and read stored values as data ([39df672](https://github.com/zeroxsolutions/zeroxsolutions/commit/39df672))

### ❤️ Thank You

- Claude Opus 5.5
- Lương Văn Tú