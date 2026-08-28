# @zeroxsolutions/typeid

TypeID codec toolkit: encode/decode the type-prefixed, K-sortable id format over uuid v7,
a `type -> prefix` registry, plain typed errors, and an optional zod codec. A thin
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
decode('user', id);         // -> '01890a5d-ac96-774b-bcce-b302099a8057'
decode('user', someWkspId); // throws TypeIdPrefixMismatch (a workspace id under the user type)
tryDecode('user', id);      // -> { ok: true, uuid } | { ok: false, error }
```

## Registry

Bind a `type -> prefix` map once (at the edge) and address ids by resource type:

```ts
import { createTypeIdRegistry } from '@zeroxsolutions/typeid';

const typeIds = createTypeIdRegistry({ users: 'user', workspaces: 'wksp' });
typeIds.encode('users', uuid);   // 'user_...'
typeIds.decode('users', wireId); // -> uuid (throws on a mismatched prefix)
typeIds.prefixOf('workspaces');  // 'wksp'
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

classResponseSchema.parse(inbound);      // wire -> uuid: what a request validator runs
z.encode(classResponseSchema, row);      // uuid -> wire: what publishing a row runs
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

## Building & testing

```sh
pnpm nx build @zeroxsolutions/typeid
pnpm nx test @zeroxsolutions/typeid
```
