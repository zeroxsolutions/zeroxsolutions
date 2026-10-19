# Search routes that skip rows, throw, and misread numbers

Measured at zeroxsolutions `a102dd1`, `@zeroxsolutions/routing` `0.0.8`, `@zeroxsolutions/query` `0.7.1`.
Fixes #22: three defects that #9's parts 1 and 2 set out of scope. Each was reproduced against `0.0.8`
before this spec was written.

## A permit list with no `maxLimit` gets the parser's 100

`bindQuery` compares the sizes a route offers with the permit list's `maxLimit` only where `P` declares
one. The query parser and the query schema both fall back to `maxLimit = 100` when the permit list has
none (`query-parser.ts:26`, `query-schema.ts:136`), so a route offering `200` against such a list
compiles, and the gateway clamps every `size=200` page to 100 rows while the pager steps by 200.

- `@zeroxsolutions/query` exports `DEFAULT_MAX_LIMIT = 100` from `query-permits.ts`, beside
  `PaginationBounds`, and both fallbacks read it. The two copies of the literal become one, and the
  routing type reads the same one.
- `SizesWithin<Keys, P>` takes the limit to compare against from `P`:

  | `P`                                            | Compared with                                          |
  | ---------------------------------------------- | ------------------------------------------------------ |
  | names `maxLimit` with a literal type           | that literal, as today                                 |
  | names `maxLimit` with a literal type, optional | that literal, which caps the page wherever it is given |

| names `maxLimit` with a wide `number`, required or optional | nothing in the type; the map's runtime `maxLimit`, as today |
| does not name `maxLimit` at all | `typeof DEFAULT_MAX_LIMIT` |

`bind-query.ts` takes the constant with `import type` and `typeof`, so `dist/search/` still loads
nothing of `query`.

- The runtime check is unchanged. At runtime `bindQuery` cannot see whether `P` named a limit, so
  defaulting there would refuse a size a literal `maxLimit` of `P` allows.
- `routing`'s peer range on `query` rises to the version that first exports the constant. Its
  `devDependencies` entry stays `workspace:*`.

A fixed `paging({ size })` stays outside the type check: its size is a runtime number, and making it a
literal is the separate deferred item about fixed sizes.

## A route's path params are decided by its `build`

`defineSearch` decides whether its functions take path params first from the route's pattern, while
`SearchRoute` decides from `Parameters<Route['build']>`. Where the two disagree, every function is
called with its arguments shifted:

| Route                                                                         | Type says             | Runtime does today                                                         |
| ----------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------- |
| `createStaticRoute('/trips/:id', () => '/trips/1')`                           | `read(input)`         | takes `input` as params; `toParams(undefined)` throws a `TypeError`        |
| `createDynamicRoute<{ id: string }>('/trips', ({ id }) => `/trips?id=${id}`)` | `read(params, input)` | takes `params` as the input; `build()` destructures `undefined` and throws |

`defineSearch` asks the runtime question the type asks: the route takes params when `route.build.length

> 0`. A `build`written with no parameter, or with a default, is static in both; one with a parameter is
> dynamic in both. The pattern parse,`hasParams`and the`path-to-regexp`import leave`define-search.ts`.

Considered and set aside: refusing a param pattern in `createStaticRoute`. It fixes the first row only,
would refuse a static route whose pattern is a catch-all kept for matching, and leaves `defineSearch` deciding
from something its type never reads.

`build.length` is 0 for a rest parameter (`(...args) => ...`) while the type sees a parameter list;
that wrapper is named in the doc comment of `defineSearch` as unsupported. No route in travel or this
repository is written that way.

## `numeric` reads only what it writes, and `lastPage` answers a page

`numeric` parses with `Number`, so `0x10` reads 16, `1e3` reads 1000, and ` 5` and `+5` read 5. A link
is typed by anyone, and a value the screen never writes should read as absent, as every other key's
does.

- `numeric` reads a value only where `String` writes the number it parses to exactly as the value
  arrived. `1e-7` and `1e+21`, which `String` writes, still read back; `1e3`, `1e+5`, `0x10`, `0b1`,
  `007`, `1.50`, `-0`, `+5`, `.5`, `5.` and surrounding spaces read as absent. Clamping and `integer` are
  unchanged.
- `lastPage(state, total)` answers 1 for a total that is not a finite number, and never more than the
  highest page the page key reads (`MAX_PAGE`, 1 000 000). A page past it reads as page 1, so a pager
  linking to it would send the reader back to the start. `MAX_PAGE` is exported from `keys.ts` to
  `paging.ts` only, not from the package.

## Testing

Every spec is written before the code and watched failing.

| Spec                                                     | Covers                                                                                                                                                                                           |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bind-query.types.spec.ts`                               | `@ts-expect-error` on a route offering 200 bound to a `P` with no `maxLimit`; a route offering 100 to the same `P` compiles; a `P` whose `maxLimit` is optional and wide still compiles with 200 |
| `query-parser.spec.ts`, `query-schema.spec.ts` (`query`) | unchanged cases stay green; one case each that a limit of 500 under no `maxLimit` is clamped to, and documented as, `DEFAULT_MAX_LIMIT`                                                          |
| `read.spec.ts`, `build.spec.ts`                          | a static route with a param pattern reads `?q=x` and builds its state; a dynamic route whose pattern has no param reads and builds with its params                                               |
| `keys.spec.ts`                                           | `numeric` reads `5`, `-5`, `2.5`, `1e-7`, `1e+21`; reads `0x10`, `1e3`, `+5`, `.5`, `5.`, ` 5` as absent; a round trip of a clamped value                                                        |
| `paging.spec.ts`                                         | `lastPage` with `NaN`, `Infinity`, `-Infinity` answers 1; with a total past `MAX_PAGE` pages answers `MAX_PAGE`                                                                                  |

## Release

- Branch `fix/routing-search-hardening`. Commits: `feat(query)` for the constant, then `fix(routing)`
  for each of the three, each inside its own package.
- `nx release version` derives `query` and `routing` from the commits; publishing waits for the user.
- Travel moves to the new versions in its own PR after publish; no travel screen changes, since none
  offers a size past its list's limit or calls `numeric`.

## Out of scope

The other deferred items of #9: a fixed size's type check, `searchTerm`/`facetCounts`, the moderation
tab, `requires`/`sortRequires`, `between`/`isNull`, the several-sort default type, the `sortOf` role
type, `*.testing.ts` in `dist`, and the per-key `repeated`.
