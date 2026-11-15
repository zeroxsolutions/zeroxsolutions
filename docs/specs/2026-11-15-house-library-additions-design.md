# Five house library additions: `jsonapi`, `query`, `typeid`, `units`

Measured at zeroxsolutions `1b0e81f`, travel `f6f56d5d9` and agent-plugins `8631aad` (each origin/master), on
2026-11-15.

## Why

travel's frontends hold their own copies of five small readings the house packages almost ship:

| Addition                                   | Package                   | travel copies                                                                                              |
| ------------------------------------------ | ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `readRelatedList`                          | `@zeroxsolutions/jsonapi` | `packages/trip-customer-react/src/lib/related-list.ts`, used by `place-media.ts` and `shared-trip-view.ts` |
| `errorOf`'s default clock                  | `@zeroxsolutions/jsonapi` | nine `lib/clock.ts` files, eight of them byte for byte, passed to 307 `errorOf` calls in 109 files         |
| `pageOffsetOf`                             | `@zeroxsolutions/query`   | three readers of `links.next`, each resolving it against a made-up origin                                  |
| `fixtureId`, `relatedFixtureId`            | `@zeroxsolutions/typeid`  | five `test/fixture-ids.ts`, two of them without `relatedFixtureId`, imported by 42 files                   |
| `'meter'` and `'foot'` in `DISTANCE_UNITS` | `@zeroxsolutions/units`   | `METRES_PER_FOOT = 0.3048` declared twice                                                                  |

Each copy is a second answer to a question the package already answers once. The `next`-link readers
already disagree: `trip-photos.ts` answers `Number('abc')`, which is `NaN`, for an offset that is not a
number, while `staff-members.ts` throws.

## 1. `readRelatedList`, `@zeroxsolutions/jsonapi/client`

In `src/client/read-document.ts`, beside `readRelated`, and exported from `src/client/index.ts`:

```ts
/**
 * The related models an `include` resolved onto `name`, a to-many relationship, in the order the
 * relationship lists them. A member the document named but did not include, and a member of another
 * `type`, is left out.
 */
export function readRelatedList<M extends { id: string; type: string }>(
  model: unknown,
  name: string,
  type: string,
): M[];
```

jsona deserializes a to-many relationship to an array, and `readRelated` answers null for an array,
because an array carries no `type`. `readRelatedList` applies `readRelated`'s test to each member:

- `model` is not an object, or `model[name]` is not an array: `[]`.
- A to-one relationship, an object, answers `[]` too. Each reader reads one cardinality, as
  `readRelated` already answers null for a to-many.
- A member that is null, not an object, of another `type`, or bare linkage (`id` and `type` and no other
  key) is skipped. A related resource with no attributes of its own is skipped with it, as
  `readRelated` already documents for a to-one.
- The kept members come back in the relationship's order, the same objects jsona built.

Spec cases, in `read-document.spec.ts` over documents run through `readResource`:

1. Two included members come back in the relationship's order.
2. A member named but not included is skipped, and its included neighbour kept.
3. A member of another type is skipped.
4. A relationship with an empty `data` array answers `[]`.
5. A to-one relationship answers `[]`, and `readRelated` on the to-many still answers null.
6. A model that is null, a string, or lacks `name` answers `[]`.

### travel migration

- `packages/trip-customer-react/src/lib/related-list.ts` is deleted; `place-media.ts` and
  `shared-trip-view.ts` import `readRelatedList` from `@zeroxsolutions/jsonapi/client`.
- `apps/web-app/src/lib/departure.ts` walks `included` by hand for `departureProvince`, which is a
  to-one. Its migration is `readResource` and the existing `readRelated`, not this function; it needs no
  release and can land before this one.

## 2. `errorOf`'s clock defaults to the system clock

```ts
export async function errorOf(
  response: {
    readonly status: number;
    readonly headers: { get(name: string): string | null };
    json(): Promise<unknown>;
  },
  clock: { now(): Date } = SYSTEM_CLOCK,
): Promise<ResponseError>;
```

`SYSTEM_CLOCK` is `{ now: () => new Date() }`, a module constant in `response-error.ts`, not exported.
The docblock's `@example` becomes `throw await errorOf(response)`, and the `@param clock` line says a spec
passes a fixed clock to pin an HTTP-date `Retry-After`.

`jsonapi` does not import `@zeroxsolutions/cosmic`'s `systemClock`. Its root also exports the message
bus and `bootstrap`, and its manifest peers on `tsyringe`, so every frontend that reads a refusal would
install a container library to get one arrow function. The parameter's structural type already accepts
cosmic's `IClock`.

A required parameter turning optional breaks no caller, so this is a `feat`.

Spec cases, in `response-error.spec.ts`, beside the fixed-clock cases that stay:

1. Called without a clock, delay-seconds are taken as sent.
2. Called without a clock, an HTTP-date one hour after the real now answers between 3599 and 3600
   seconds, which proves the default reads the real time.

### travel migration

- Every `errorOf(response, systemClock)` drops its second argument; a spec that passes a fixed clock
  keeps it.
- The nine `lib/clock.ts` files (`apps/back-office-app`, `apps/marketing-site`, `apps/web-app`,
  `packages/campaign-customer-react`, `notification-customer-react`, `rates-customer-react`,
  `safety-customer-react`, `trip-customer-react`, `usage-staff-react`) are deleted where `errorOf` was
  their only reader. `apps/back-office-app` keeps its file, because `emergency-numbers-sheet.tsx` reads
  `systemClock.now()` for a write body.

## 3. `pageOffsetOf`, `@zeroxsolutions/query`

In `src/collection-links.ts`, beside `collectionLinks`, so the reader and the writer name
`page[offset]` in one file:

```ts
/**
 * The `page[offset]` a pagination link that {@link collectionLinks} wrote asks for, or undefined where the
 * link is null, names no offset, or names one that is not a non-negative integer. A link may be a path with
 * no origin; only its query is read.
 */
export function pageOffsetOf(link: string | null): number | undefined;
```

- The link is parsed as a URL against a fixed base, so a path and an absolute URL read alike, and the
  base is never requested. A link the URL parser refuses answers undefined.
- `URLSearchParams` decodes `page%5Boffset%5D`, which is how `collectionLinks` writes the name.
- The value must match `^\d+$` and be a safe integer; `1.5`, `-1`, `1e3`, `''` and `abc` answer
  undefined.

A link with no `page[offset]` answers undefined, though `collectionLinks` writes `first` and `self`
that way at offset 0. The callers read `next`, which `collectionLinks` always writes with an offset,
and a `getNextPageParam` takes undefined as "no next page". Answering 0 would send a malformed `next`
back to the first page in a loop.

The function is a pure string reading with no `zod`, so a frontend importing it loads nothing new;
travel's frontends already import `renderCollectionQuery` from the same root.

Spec cases, in `collection-links.spec.ts`:

1. Round trip: for a total of 45 and a limit of 20, `pageOffsetOf` of each of `collectionLinks`'s
   `next`, `prev` and `last` answers the offset `pageOffsets` computed.
2. A path with no origin and an absolute URL with the same query answer the same offset.
3. A link with other parameters before and after `page[offset]` answers the offset.
4. `null` answers undefined.
5. A link with no `page[offset]` answers undefined.
6. `page[offset]=` empty, `-1`, `1.5`, `1e3`, `abc`, and `9007199254740992` each answer undefined.

### travel migration

- `apps/web-app/src/queries/place-reviews.ts` and `packages/trip-customer-react/src/queries/trip-photos.ts`:
  `nextOffsetOf` becomes `getNextPageParam: (page) => pageOffsetOf(page.links.next)`, and the
  `LINK_BASE` constant goes.
- `apps/back-office-app/src/queries/staff-members.ts`: `nextOffset` keeps its two throws, which are
  that caller's policy for a list it must read whole, and reads the offset with
  `pageOffsetOf(next ?? null)`. Its offsets become numbers rather than strings.

## 4. `fixtureId` and `relatedFixtureId`, `@zeroxsolutions/typeid/testing`

A new folder `src/lib/testing/`, holding `fixture-id.ts`, its spec, and an `index.ts` that is the
subpath's entry, as `@zeroxsolutions/media` lays out its `./testing`:

```json
"./testing": {
  "types": "./dist/lib/testing/index.d.ts",
  "import": "./dist/lib/testing/index.js",
  "default": "./dist/lib/testing/index.js"
}
```

It is a subpath and not part of the root because production code must not load it: only specs and
fixtures import it. It imports only `../codec.js`, so it pulls in no `zod`. Nothing in it runs at load,
so `sideEffects` keeps naming `./dist/zod.js` alone. The build is the plain `tsc` emit, which writes
`dist/lib/testing/` with no extra entry point. No dependency is added: `typeid-js` is already a runtime
dependency.

```ts
/**
 * Fixture `key`'s id under `prefix`, one `decode(prefix, id)` accepts: `fixtureId('place', 1)` is
 * `place_01k6gz8100e008000000000001`, `fixtureId('place', 'lake')` is `place_01k6gz8100e008000000001ake`.
 *
 * @param key - a non-negative integer below 10^12, or a word of 1 to 12 lowercase letters and digits
 * @throws RangeError for any other key
 * @throws TypeIdMalformed for a prefix TypeID refuses
 */
export function fixtureId<const P extends string>(prefix: P, key: number | string): `${P}_${string}`;

/**
 * The id under `prefix` that ends as `id` does, for a fixture row named after the row it belongs to.
 *
 * @throws TypeIdMalformed where `id` does not end in a 26-character TypeID suffix, or `prefix` is refused
 */
export function relatedFixtureId<const P extends string>(prefix: P, id: string): `${P}_${string}`;
```

Behaviour, copied from travel's `apps/web-app/src/test/fixture-ids.ts`:

- The id is `prefix`, `_`, the head `01k6gz8100e008`, and a 12-character tail.
- A number's tail is its decimal digits, padded with `0` to 12. Decimal digits are Crockford base32
  digits too, so the tail reads as the number in a diff.
- A word's tail swaps `i` and `l` for `1`, `o` for `0` and `u` for `v`, the four letters Crockford
  base32 leaves out, then pads with `0` to 12.
- Two keys can spell one id: `1`, `'1'`, `'i'` and `'l'` are all `...000000000001`. A spec names its
  fixtures, so it picks keys that differ.
- Each function ends by calling `decode(prefix, id)` and returns `id` only if that succeeds, so a fixture
  that could not have arrived over the wire fails where it is built.

What travel's copy does not do, and this one adds: a number that is negative, fractional, unsafe or
10^12 and above, and a word with a character outside `[0-9a-z]`, throw `RangeError`. travel's copy turns
`1.5` into a tail holding `.`, and a test then fails far from the fixture, on a decode.

### The head stays fixed

`01k6gz8100e008` decodes to `0199a1f4-0400-7000-8000-...`: a uuid v7 timestamp, the version nibble `7`
and the variant bits `10`. The tail spans the uuid's last 60 bits, all below the variant, so every tail
of 12 base32 characters decodes. A caller-chosen head can break the version or the variant, and the id
then fails `decode` or a `z.uuid()` check. 211 travel files spell the head literally in an expected id
or a fixture row, and an option would let one context's fixtures stop matching them. A caller that needs
another timestamp, to test ordering by creation, writes `encode(prefix, uuid)` with the uuid it means.

Spec cases, in `fixture-id.spec.ts`:

1. `fixtureId('place', 1)` and `fixtureId('place', 'lake')` answer the two ids the docblock names.
2. `decode` accepts `fixtureId('place', k)` for `k` of 0, 999999999999, `'zzzzzzzzzzzz'`, and a word
   using each of `i`, `l`, `o`, `u`, and answers a uuid of version 7.
3. `fixtureId('place', 1)` and `fixtureId('place', 2)` differ, and sort in key order.
4. `RangeError` for -1, 1.5, 10^12, `Number.NaN`, `''`, `'thirteenchars'`, `'Lake'` and `'la-ke'`.
5. `TypeIdMalformed` for the prefix `'Place'`.
6. `relatedFixtureId('photo', fixtureId('trip', 'lake'))` ends in the trip id's 26 characters and
   decodes under `photo`.
7. `relatedFixtureId('photo', 'trip_123')` throws `TypeIdMalformed`.

### travel migration

The five `test/fixture-ids.ts` (`apps/web-app`, `packages/notification-customer-react`,
`notification-customer-web`, `trip-customer-react`, `trip-customer-web`) are deleted and their 42
importers import from `@zeroxsolutions/typeid/testing`. Each package takes `@zeroxsolutions/typeid` as
a development dependency where it does not already have it as a runtime one. A fixture whose key
travel's copy accepted and this one refuses fails at the fixture; none is known.

## 5. `'meter'` and `'foot'` in `@zeroxsolutions/units`

```ts
export const DISTANCE_UNITS = ['kilometer', 'meter', 'mile', 'foot'] as const;
```

Both are ECMA-402 unit identifiers, so `Intl.NumberFormat`'s `unit` style formats them under the same
names. The order groups each system and keeps `kilometer` first, so `heldUnit(undefined, DISTANCE_UNITS)`
still opens on it.

`convertDistance` converts between all four through metres:

| Unit        | Metres in one, exact |
| ----------- | -------------------- |
| `meter`     | 1                    |
| `kilometer` | 1000                 |
| `foot`      | 0.3048               |
| `mile`      | 1609.344             |

`value * METRES_PER[from] / METRES_PER[to]`, and `value` unchanged when `from === to`, so a same-unit
call does no floating-point work. The 1959 agreement defines the foot and the mile exactly; the
module's comment already says so of the mile.

### This one is breaking

`DistanceUnit` widens from two members to four. A consumer that switches over it, keys a `Record` by
it, or offers `DISTANCE_UNITS` to a reader sees two new members. In travel:

- `packages/rates-customer-web`'s converter offers `DISTANCE_UNITS` in its picker, so it gains a metre
  and a foot row, and its `converter.units.distance` messages need `meter` and `foot` in each of its
  five locales.
- `packages/trip-customer-react/src/lib/distance-ahead.ts`, `trip-customer-web`'s `map-root.tsx`,
  `today-root.tsx`, the two pages and `test/route-props.tsx` type the traveller's preference as the
  package's `DistanceUnit`. `distanceAhead` would read `'foot'` as metric. They narrow to the
  preference `@zeroxsolutions/traveller` stores, which stays `['kilometer', 'mile']`.

So the commit is `feat(units)!` with a `BREAKING CHANGE:` footer, and the number comes off the dry run.

Considered: a separate list of every convertible length, leaving `DISTANCE_UNITS` as the two a reader
picks between. The brief adds both to `DISTANCE_UNITS`, and the converter offering metres and feet is
what a traveller converting a sign wants.

Spec cases, in `conversion.spec.ts`:

1. Each of the twelve ordered pairs converts 1 of `from` to the exact ratio the table gives, within
   `toBeCloseTo`'s default precision.
2. 1 mile is 5280 feet, and 1 kilometer is 1000 meters.
3. A same-unit call answers its input for each unit.
4. `heldUnit(undefined, DISTANCE_UNITS)` still answers `'kilometer'`.

### travel migration

- `apps/web-app/.../place-safety.tsx` and `packages/trip-customer-react/src/lib/distance-ahead.ts`
  drop `METRES_PER_FOOT` and call `convertDistance(metres, 'meter', 'foot')`; `place-safety.tsx` also
  drops `METRES_PER_MILE`.
- The narrowing and the converter's messages above.

## Releases

On 0.x, nx turns a `feat` into a patch and a breaking change into a minor. One commit per package, so
no commit attributes a change to a package it does not touch. The numbers below are what those rules
predict from the manifests; the released number is the one the dry run prints.

| Package   | Now    | Commit                           | Expected |
| --------- | ------ | -------------------------------- | -------- |
| `jsonapi` | 0.15.0 | `feat(jsonapi)`, changes 1 and 2 | 0.15.1   |
| `query`   | 0.7.5  | `feat(query)`                    | 0.7.6    |
| `typeid`  | 0.5.1  | `feat(typeid)`                   | 0.5.2    |
| `units`   | 0.0.2  | `feat(units)!`                   | 0.1.0    |

The version run is scoped with `--projects` to these four. `query`'s dependents (`db`, `server`, and
`routing` as a peer) and `jsonapi`'s (`server`) still take a dependency patch from it, and `server`
pins its house dependencies exactly, so a consumer bumps `server`, `jsonapi` and `query` together.

## agent-plugins skills these make stale

Not edited here. Each goes in the same round as the release that makes it stale.

| Skill file                                                                                        | What goes stale                                                                                      |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `gundam/skills/querying-the-api-from-a-frontend/SKILL.md`                                         | line 147, `throw await errorOf(response, clock)`, which passes a clock no caller needs               |
| `gundam/skills/querying-the-api-from-a-frontend/test-a-refusal-read-through-the-house-readers.md` | the two-argument `errorOf` it records                                                                |
| `gundam/skills/querying-the-api-from-a-frontend/test-a-write-sent-as-a-request-document.md`       | lines 74 and 97 list `@acme/jsonapi/client`'s exports without `readRelatedList`                      |
| `gundam/skills/querying-the-api-from-a-frontend/references/tanstack-query.md`                     | its paged list names `infiniteQueryOptions` and no `getNextPageParam`; `pageOffsetOf` is that reader |
| `gundam/skills/composing-house-packages/SKILL.md`                                                 | the `typeid` row, "the type-prefixed id codec and its validator schema", lacks the fixture ids       |
| `gundam/skills/writing-unit-tests/references/zod.md`                                              | its fixture id is a raw uuid; a wire TypeID fixture now comes from `typeid/testing`                  |

`collectionLinks` is taught in `writing-an-http-route` (`answering-a-document-at-the-edge.md`,
`references/hono.md` and four `test-*.md`); the writer does not change, so none of them goes stale.
`convertDistance` and `DISTANCE_UNITS` appear in no skill.

## Out of scope

- `underField` on `refusalsByField`: zeroxsolutions#95 dropped it on purpose, and its callers move the
  refusal themselves.
- `isTypeId`: `tryDecode(prefix, value).ok` already answers it.
- `hasErrorCode`: each caller picks the first error or any error, with or without the status.
- `nextOffsetByTotal`: `readCollection` says a count in `meta` is one surface's convention.
- `readAllPages`: one caller, `staff-members.ts`.
- `readLinkage`: callers already read typed linkage off the document.
- `kilometresBetween`: no frontend caller.
- `jsonApiFetch`, `shortDistance`, `clockOf*` and a `calendar` package: wrappers, or display choices
  that belong to each caller.
- Any travel file, and any agent-plugins file. Each migration follows its release.
- The releases. The owner merges, then the release derives each version.
