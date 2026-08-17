import { z } from 'zod';
import { decode, encode, tryDecode } from './codec.js';

/**
 * The codec `.typeid()` returns: a TypeID of `prefix` on the wire, the receiving uuid v7 behind it.
 *
 * A template literal rather than a plain string buys the value its `` `${P}_${string}` `` type and a
 * JSON Schema of `type: string` with the prefix in its pattern, where an opaque node would tell a client
 * nothing. The refinement behind it catches the case the pattern cannot see - a well-formed prefix whose
 * suffix decodes to nothing - and between them they are what keeps `decode`'s throw unreachable, since a
 * transform that throws escapes `safeParse` rather than failing it (measured by removing both).
 */
function typeIdCodec<const P extends string>(prefix: P, uuid: z.ZodUUID) {
  const wire = z.templateLiteral([`${prefix}_`, z.string()]).refine((value) => tryDecode(prefix, value).ok, {
    message: `Invalid TypeID (expected prefix "${prefix}")`,
  });
  type Wire = z.infer<typeof wire>;

  return z.codec(wire, uuid, {
    decode: (typeId) => decode(prefix, typeId),
    // Both sides are the same string, spelled as typeid-js's conditional and as zod's template literal.
    // TypeScript resolves neither while `P` is a type parameter, so the cast is the whole gap.
    encode: (uuid) => encode(prefix, uuid) as Wire,
  });
}

declare module 'zod' {
  interface ZodUUID {
    /**
     * This uuid as it crosses a boundary: `z.uuid().typeid('user')` accepts `user_01h...` and answers it,
     * while everything behind the boundary keeps the raw uuid v7.
     *
     * **Direction follows the call.** `.parse` decodes wire -> uuid (what a request validator runs);
     * `z.encode` encodes uuid -> wire (what publishing a row runs). Reaching for the wrong one fails
     * loudly - publishing through `.parse` hands the wire side a raw uuid, which it refuses.
     *
     * What stays silent is a field nobody chained this onto: it publishes its uuid raw, and no schema
     * here can see a boundary it was never put on.
     */
    typeid<const P extends string>(prefix: P): ReturnType<typeof typeIdCodec<P>>;
  }
}

/**
 * Installs `.typeid(prefix)` on `z.uuid()`, so a schema states the boundary spelling where it already
 * states the column, and one declaration serves both directions.
 *
 * **The `./zod` entry already calls this on itself**, so a consumer imports it and is done. What is left
 * for this export is a tree holding two copies of zod, where the entry patched the other one's prototype:
 * pass the `z` you actually build schemas with. Calling it twice is a no-op.
 *
 * `zod` is a peer dependency to keep that case rare rather than normal.
 */
export function extendZodWithTypeId(zod: typeof z): void {
  if (typeof zod.ZodUUID.prototype.typeid !== 'undefined') {
    return;
  }
  zod.ZodUUID.prototype.typeid = function typeid<const P extends string>(this: z.ZodUUID, prefix: P) {
    // The receiver is the column's own declaration, so a `.describe()` / `.meta()` on it survives.
    return typeIdCodec(prefix, this);
  };
}
