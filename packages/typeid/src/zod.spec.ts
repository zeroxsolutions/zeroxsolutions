import { z } from 'zod';
import './zod.js';
import { encode } from './lib/codec.js';

const UUID = '01890a5d-ac96-774b-bcce-b302099a8057';

describe('the ./zod entry', () => {
  // Importing it IS the installation - there is no call a consumer can import the type and then forget,
  // which would compile green and die at runtime on the first `.typeid()`.
  it('installs .typeid() on import, with nothing else called', () => {
    expect(z.uuid().typeid('user').parse(encode('user', UUID))).toBe(UUID);
  });
});
