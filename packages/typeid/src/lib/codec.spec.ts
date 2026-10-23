import { decode, encode, tryDecode } from './codec.js';
import { TypeIdMalformed, TypeIdPrefixMismatch } from './errors.js';

const UUID = '01890a5d-ac96-774b-bcce-b302099a8057';
// Base32 of the right length, whose bits spell no uuid: typeid-js parses it and only `toUUID()` refuses it.
const NOT_A_UUID = 'user_01k6bq5n9xf3yxw2s7d8m4tqc1';

describe('typeid codec', () => {
  it('encodes a uuid v7 as a prefixed TypeID', () => {
    expect(encode('user', UUID).startsWith('user_')).toBe(true);
  });

  it('round-trips encode -> decode back to the same uuid', () => {
    expect(decode('user', encode('user', UUID))).toBe(UUID);
  });

  it('rejects a mismatched prefix with TypeIdPrefixMismatch', () => {
    expect(() => decode('user', encode('wksp', UUID))).toThrow(TypeIdPrefixMismatch);
  });

  it('rejects a malformed string with TypeIdMalformed', () => {
    expect(() => decode('user', 'not-a-typeid')).toThrow(TypeIdMalformed);
  });

  it('rejects a suffix whose bits spell no uuid with TypeIdMalformed', () => {
    expect(() => decode('user', NOT_A_UUID)).toThrow(TypeIdMalformed);
  });

  it('tryDecode returns a typed error, never a throw, on a suffix whose bits spell no uuid', () => {
    const result = tryDecode('user', NOT_A_UUID);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(TypeIdMalformed);
    }
  });

  it('tryDecode returns a discriminated ok result', () => {
    expect(tryDecode('user', encode('user', UUID))).toEqual({ ok: true, uuid: UUID });
  });

  it('tryDecode returns a typed error on a cross-type id', () => {
    const result = tryDecode('user', encode('wksp', UUID));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(TypeIdPrefixMismatch);
    }
  });
});
