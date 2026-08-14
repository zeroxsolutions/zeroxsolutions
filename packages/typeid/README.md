# @zeroxsolutions/typeid

TypeID codec toolkit: encode/decode the type-prefixed, K-sortable id format over uuid v7,
a `type -> prefix` registry, plain typed errors, and an optional zod boundary schema. A thin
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

## Zod boundary schema (optional peer)

The `./zod` entry needs `zod` as a peer. `typeIdSchema(prefix)` validates a path/body id and
transforms it to the raw uuid v7 for the domain:

```ts
import { typeIdSchema } from '@zeroxsolutions/typeid/zod';

const UserIdParam = typeIdSchema('user');
UserIdParam.parse('user_01h455vb4pex5vsknk084sn02q'); // -> the uuid
UserIdParam.safeParse('not-a-typeid').success;         // false
```

## Errors

`TypeIdMalformed` and `TypeIdPrefixMismatch` are plain `Error` subclasses carrying only the
offending value - no wire format, no HTTP status. A transport maps them to a 400 by type.

## Building & testing

```sh
pnpm nx build @zeroxsolutions/typeid
pnpm nx test @zeroxsolutions/typeid
```
