import { z } from 'zod';
import './zod.js';
import { encode } from './lib/codec.js';

const UUID = '01890a5d-ac96-774b-bcce-b302099a8057';

describe('the ./zod entry', () => {
  it('installs .typeid() on import, with nothing else called', () => {
    expect(z.uuid().typeid('user').parse(encode('user', UUID))).toBe(UUID);
  });
});
