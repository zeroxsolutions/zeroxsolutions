# @zeroxsolutions/routing

Tiny route helpers for the ZeroX stack (on `path-to-regexp`): build typed static and dynamic route
descriptors and match a path against them. Isomorphic — runs anywhere JS runs.

## Install

```sh
pnpm add @zeroxsolutions/routing
```

## Quickstart

A route pairs its pattern with the builder that produces a concrete URL, so one declaration serves
both directions — building a link and matching an incoming path:

```ts
import { createStaticRoute, createDynamicRoute } from '@zeroxsolutions/routing';

const home = createStaticRoute('/home', () => '/home');
home.build();                 // '/home'
home.matcher('/home');        // truthy
home.matcher('/elsewhere');   // false

const student = createDynamicRoute<{ id: string }>('/students/:id', ({ id }) => `/students/${id}`);
student.build({ id: 'abc' }); // '/students/abc'
student.matcher('/students/abc');  // { path, params: { id: 'abc' }, ... }
student.matcher('/teachers/abc');  // false
```

The builder is passed in rather than derived from the pattern: interpolating the params back into the
pattern is not always the URL you want (a trailing slash, a query string, an absolute origin), and a
function says exactly which one it is.

For a one-off test with no route object, `isMatch` takes the pattern directly:

```ts
import { isMatch } from '@zeroxsolutions/routing';

isMatch('/students/:id', '/students/abc'); // true
isMatch('/students/:id', '/teachers/abc'); // false
```

## API reference

The version-accurate API **is the shipped types** — every export (`createStaticRoute`,
`createDynamicRoute`, `isMatch`, and the `StaticRoute` / `DynamicRoute` types) carries TSDoc compiled
into `dist/**/*.d.ts`. Read it in your editor or at `node_modules/@zeroxsolutions/routing/dist/`. This
README does not restate the API — the types are the source of truth and never drift from the version.

## Building & testing

```sh
pnpm nx build @zeroxsolutions/routing
pnpm nx test @zeroxsolutions/routing
```
