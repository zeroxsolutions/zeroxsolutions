# @zeroxsolutions/typeid

TypeID codec toolkit: encode/decode the type-prefixed, K-sortable id format over uuid v7,
plain typed errors, and the zod codec the schemas use. A thin
wrapper over [`typeid-js`](https://github.com/jetify-com/typeid-js) with the conventions the
ZeroXSolutions services and edge gateway share.

The id model: uuid v7 stays the internal key (DB + domain), and a TypeID
(`user_01h455vb4pex5vsknk084sn02q`) is the self-describing, mis-paste-proof representation on
the client-facing wire. Encode on the way out, decode-and-validate-prefix on the way in - at
one seam, the edge.

## Install

```sh
pnpm add @zeroxsolutions/typeid
```

## Core codec

```ts
import { encode, decode, tryDecode } from '@zeroxsolutions/typeid';

const id = encode('user', '01890a5d-ac96-774b-bcce-b302099a8057'); // 'user_01h455vb4pex...'
decode('user', id); // -> '01890a5d-ac96-774b-bcce-b302099a8057'
decode('user', someWkspId); // throws TypeIdPrefixMismatch (a workspace id under the user type)
tryDecode('user', id); // -> { ok: true, uuid } | { ok: false, error }
```

## Zod codec (optional peer)

The `./zod` entry needs `zod` (4.x) as a peer and adds exactly one thing: `.typeid(prefix)` on
`z.uuid()`, so a schema states the boundary spelling where it already states the column. **Importing
it is the installation** - the same way `@hono/zod-openapi` installs `.openapi()` on its own import:

```ts
import { z } from '@hono/zod-openapi';
import '@zeroxsolutions/typeid/zod';

const classResponseSchema = classSelectSchema.extend({
  id: z.uuid().describe('the class id').typeid('class'),
});

classResponseSchema.parse(inbound); // wire -> uuid: what a request validator runs
z.encode(classResponseSchema, row); // uuid -> wire: what publishing a row runs
```

The import is needed regardless - it is what brings the `zod` module augmentation into the program -
so there is no separate call to forget. `extendZodWithTypeId(zod)` is exported for the one case this
does not cover: a tree really holding two copies of zod, where the entry patched the wrong prototype.

**Direction follows the call**, and reaching for the wrong one fails loudly: publishing through
`.parse` hands the wire side a raw uuid, which it refuses. What stays silent is a field nobody chained
`.typeid()` onto - it publishes its uuid raw, and no schema here can see a boundary it was never put
on, so a surface that publishes wants its own check that the shape it advertises carries no uuid.

A generated document renders the input side: `type: string` with the prefix in its pattern, never
`format: uuid`. The receiver is kept as the uuid side, so a `.describe()` or `.meta()` on it survives
the chain.

The wire value types as **`string`**, not `` `class_${string}` ``, and that is a decision rather than an
oversight: the narrow type would propagate to every caller typed off the route, down to a browser that
read the id out of a URL. Both spellings reject the same input and emit the same pattern.

## Errors

`TypeIdMalformed` (carrying `value`) and `TypeIdPrefixMismatch` (carrying `expected`, `actual` and
`value`) are plain `Error` subclasses - no wire format, no HTTP status. A transport maps them to a
400 by type. Both are thrown by `decode` and returned, rather than thrown, by `tryDecode`.

## Fixture ids (`./testing`)

A spec builds a fixture's id with `fixtureId`, which reads as the fixture it names in a diff and decodes as
an id that came over the wire would. The entry is for specs and fixtures, so production code never loads it:

```ts
import { decode } from '@zeroxsolutions/typeid';
import { fixtureId, relatedFixtureId } from '@zeroxsolutions/typeid/testing';

fixtureId('place', 1); // 'place_01k6gz8100e008000000000001'
fixtureId('place', 'lake'); // 'place_01k6gz8100e008000000001ake'
relatedFixtureId('photo', fixtureId('trip', 'lake')); // 'photo_01k6gz8100e008000000001ake'
decode('place', fixtureId('place', 1)); // '0199a1f4-0400-7000-8000-000000000001'
```

Every id shares the head `01k6gz8100e008`, a uuid v7 timestamp with its version and variant bits, and ends
in a 12-character tail. A number's tail is its digits; a word's swaps `i` and `l` for `1`, `o` for `0` and
`u` for `v`, the letters Crockford base32 leaves out, so `1`, `'i'` and `'l'` spell one id. A key that is
not a non-negative integer below 10^12 or a word of 1 to 12 lowercase letters and digits throws `RangeError`,
and an id that would not decode throws `TypeIdMalformed` where the fixture is built. A spec that needs
another timestamp, to test ordering by creation, writes `encode(prefix, uuid)` with the uuid it means.

## Building & testing

```sh
pnpm nx build @zeroxsolutions/typeid
pnpm nx test @zeroxsolutions/typeid
```
