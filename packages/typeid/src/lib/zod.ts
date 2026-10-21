import { z } from 'zod';
import { decode, encode, tryDecode } from './codec.js';

/**
 * The codec `.typeid()` returns: a TypeID of `prefix` on the wire, the receiving uuid v7 behind it.
 *
 * `prefix` is interpolated into the pattern unescaped because the TypeID spec restricts a prefix to
 * lowercase ASCII and `_`, so it carries no regex metacharacter. The regex and the refinement together
 * are what keep `decode`'s throw unreachable: in zod@4.3.6 a codec transform that throws escapes
 * `safeParse` rather than failing it (measured 2026-08-28 by removing both). The regex aborts, so an
 * id whose prefix is wrong reports that once rather than failing the refinement too.
 */
function typeIdCodec<const P extends string>(
  prefix: P,
  uuid: z.ZodUUID,
): z.ZodCodec<z.ZodType<`${P}_${string}`, `${P}_${string}`>, z.ZodUUID> {
  // zod types a regex-checked string as `string`; the regex is what makes the prefixed template true.
  const wire = z
    .string()
    .regex(new RegExp(`^${prefix}_`), { abort: true })
    .refine((value) => tryDecode(prefix, value).ok, {
      message: `Invalid TypeID (expected prefix "${prefix}")`,
    }) as z.ZodType<`${P}_${string}`, `${P}_${string}`>;

  return z.codec(wire, uuid, {
    decode: (typeId) => decode(prefix, typeId),
    // `encode` types an empty prefix as `string`; that prefix's bare TypeIDs fail the wire regex, so no codec over it works.
    encode: (uuid) => encode(prefix, uuid) as `${P}_${string}`,
  });
}

declare module 'zod' {
  interface ZodUUID {
    /**
     * This uuid as it crosses a boundary: `.parse` decodes wire to uuid, `z.encode` encodes uuid to wire.
     *
     * The wire side types as `` `${P}_${string}` ``, so another resource's id, or a plain `string`, does not
     * compile where this one belongs; narrow a path param or a stored TypeID through `.parse` or a guard
     * first. The uuid side stays `string`.
     */
    typeid<const P extends string>(prefix: P): ReturnType<typeof typeIdCodec<P>>;
  }
}

/**
 * Installs `.typeid(prefix)` on `z.uuid()`; calling it twice is a no-op.
 *
 * Importing the `./zod` entry already runs this, so the export exists only for a tree holding two
 * copies of zod: pass the `z` you actually build schemas with, not the one the entry patched.
 */
export function extendZodWithTypeId(zod: typeof z): void {
  if (typeof zod.ZodUUID.prototype.typeid !== 'undefined') {
    return;
  }
  zod.ZodUUID.prototype.typeid = function typeid<const P extends string>(
    this: z.ZodUUID,
    prefix: P,
  ): ReturnType<typeof typeIdCodec<P>> {
    // The receiver is the column's own declaration, so a `.describe()` / `.meta()` on it survives.
    return typeIdCodec(prefix, this);
  };
}
