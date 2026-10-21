import { z } from 'zod';
import { encode } from './codec.js';
import { extendZodWithTypeId } from './zod.js';

/**
 * The wire side of `.typeid(P)` carries its prefix in the type. A regression turns a `@ts-expect-error` below into an
 * unused directive, so this file only counts where `typecheck` covers spec files.
 */

extendZodWithTypeId(z);

const UUID = '01890a5d-ac96-774b-bcce-b302099a8057';
const placeId = z.uuid().typeid('place');
const memberId = z.uuid().typeid('member');

const memberWire: z.input<typeof memberId> = encode('member', UUID);
const placeWire: z.input<typeof placeId> = encode('place', UUID);
const published: `place_${string}` = z.encode(placeId, UUID);
// @ts-expect-error - a member's id is not a place's
const crossed: z.input<typeof placeId> = memberWire;
// @ts-expect-error - a word beside an id in a path, such as `new`, is no id
const word: z.input<typeof placeId> = 'new';
// The uuid side is untouched: a decoded id is the plain uuid string it always was.
const decoded: string = placeId.parse(placeWire);

describe('the wire side of z.uuid().typeid()', () => {
  it('costs nothing at runtime', () => {
    void [crossed, word];
    expect(published).toBe(placeWire);
    expect(decoded).toBe(UUID);
  });
});
