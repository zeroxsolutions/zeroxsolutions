import { TypeID } from 'typeid-js';
import { TypeIdMalformed, TypeIdPrefixMismatch } from './errors.js';

/** The outcome of a non-throwing {@link tryDecode}. */
export type DecodeResult =
  | { readonly ok: true; readonly uuid: string }
  | { readonly ok: false; readonly error: TypeIdMalformed | TypeIdPrefixMismatch };

/**
 * Encode a uuid v7 as a prefixed, K-sortable TypeID: `encode('user', uuid) -> 'user_01h...'`.
 *
 * The return type carries the prefix, so `encode('user', id)` is not assignable where a `wksp_` id is
 * wanted. `typeid-js` already states this on `TypeID.toString()`; declaring it `string` here is what
 * would throw it away for every caller.
 */
export function encode<const P extends string>(prefix: P, uuid: string) {
  return TypeID.fromUUID(prefix, uuid).toString();
}

/**
 * Decode a TypeID back to its uuid v7, requiring `prefix`.
 * @throws TypeIdMalformed when the string is not a well-formed TypeID.
 * @throws TypeIdPrefixMismatch when it is well-formed but carries a different prefix.
 */
export function decode(prefix: string, typeId: string): string {
  let parsed: TypeID<string>;
  try {
    parsed = TypeID.fromString(typeId);
  } catch (cause) {
    throw new TypeIdMalformed(typeId, { cause });
  }
  const actual = parsed.getType();
  if (actual !== prefix) {
    throw new TypeIdPrefixMismatch(prefix, actual, typeId);
  }
  return parsed.toUUID();
}

/** Non-throwing {@link decode}: a discriminated result instead of a throw. */
export function tryDecode(prefix: string, typeId: string): DecodeResult {
  try {
    return { ok: true, uuid: decode(prefix, typeId) };
  } catch (error) {
    if (error instanceof TypeIdMalformed || error instanceof TypeIdPrefixMismatch) {
      return { ok: false, error };
    }
    throw error;
  }
}
