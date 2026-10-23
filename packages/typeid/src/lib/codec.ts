import { TypeID } from 'typeid-js';
import { TypeIdMalformed, TypeIdPrefixMismatch } from './errors.js';

/** A `resource type -> prefix` map, e.g. `{ users: 'user', workspaces: 'wksp' }`. */
export type PrefixMap = Readonly<Record<string, string>>;

/** The outcome of a non-throwing {@link tryDecode}. */
export type DecodeResult =
  | { readonly ok: true; readonly uuid: string }
  | { readonly ok: false; readonly error: TypeIdMalformed | TypeIdPrefixMismatch };

/**
 * Encode a uuid v7 as a prefixed, K-sortable TypeID: `encode('user', uuid) -> 'user_01h...'`.
 *
 * The return type restates what `typeid-js@1.2.0` types `TypeID.toString()` as, its empty-prefix
 * branch included; annotating it `string` here would widen that away for every caller.
 */
export function encode<const P extends string>(prefix: P, uuid: string): P extends '' ? string : `${P}_${string}` {
  return TypeID.fromUUID(prefix, uuid).toString();
}

/**
 * Decode a TypeID back to its uuid v7, requiring `prefix`.
 * @throws TypeIdMalformed when the string is not a well-formed TypeID, its suffix's bits spelling no uuid included.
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
  // typeid-js checks a suffix's alphabet and length when it parses, and its uuid's bits only here.
  try {
    return parsed.toUUID();
  } catch (cause) {
    throw new TypeIdMalformed(typeId, { cause });
  }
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
