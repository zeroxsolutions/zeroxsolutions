# @zeroxsolutions/routing

Tiny route helpers for the ZeroX stack (on `path-to-regexp`): build typed static and dynamic route
descriptors and match a path against them. Isomorphic — runs anywhere JS runs.

## Install

```sh
pnpm add @zeroxsolutions/routing
```

## Quickstart

```ts
import { createStaticRoute, createDynamicRoute, isMatch } from '@zeroxsolutions/routing';

const home = createStaticRoute('/');
const user = createDynamicRoute('/users/:id');

isMatch(user, '/users/42'); // true
isMatch(home, '/users/42'); // false
```

## API reference

The version-accurate API **is the shipped types** — every export (`createStaticRoute`,
`createDynamicRoute`, `isMatch`, and the `StaticRoute` / `DynamicRoute` types) carries TSDoc compiled
into `dist/**/*.d.ts`. Read it in your editor or at `node_modules/@zeroxsolutions/routing/dist/`. This
README does not restate the API — the types are the source of truth and never drift from the version.
