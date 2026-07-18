import { typeIdSchema } from './typeid-zod.js';
import { encode } from './codec.js';

const UUID = '01890a5d-ac96-774b-bcce-b302099a8057';

describe('typeIdSchema', () => {
  it('parses a valid TypeID to its uuid', () => {
    expect(typeIdSchema('user').parse(encode('user', UUID))).toBe(UUID);
  });

  it('fails a malformed id', () => {
    expect(typeIdSchema('user').safeParse('not-a-typeid').success).toBe(false);
  });

  it('fails a mismatched prefix', () => {
    expect(typeIdSchema('user').safeParse(encode('wksp', UUID)).success).toBe(false);
  });
});
