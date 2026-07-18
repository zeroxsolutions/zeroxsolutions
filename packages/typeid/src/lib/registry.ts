import { decode, encode, tryDecode, type DecodeResult } from './codec.js';

/** A `resource type -> prefix` map, e.g. `{ users: 'user', workspaces: 'wksp' }`. */
export type PrefixMap = Readonly<Record<string, string>>;

/** A TypeID codec bound to a `type -> prefix` map, built once at the edge. */
export interface TypeIdRegistry<TMap extends PrefixMap> {
  encode(type: keyof TMap, uuid: string): string;
  decode(type: keyof TMap, typeId: string): string;
  tryDecode(type: keyof TMap, typeId: string): DecodeResult;
  prefixOf(type: keyof TMap): string;
}

/** Build a {@link TypeIdRegistry} from a `type -> prefix` map, keyed by the resource type. */
export function createTypeIdRegistry<TMap extends PrefixMap>(
  map: TMap,
): TypeIdRegistry<TMap> {
  return {
    encode: (type, uuid) => encode(map[type], uuid),
    decode: (type, typeId) => decode(map[type], typeId),
    tryDecode: (type, typeId) => tryDecode(map[type], typeId),
    prefixOf: (type) => map[type],
  };
}
