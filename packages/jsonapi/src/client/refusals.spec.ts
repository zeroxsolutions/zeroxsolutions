import type { ErrorObject } from '@zeroxsolutions/response';
import { refusalsByField, refusalsOf } from './refusals.js';
import { errorOf } from './response-error.js';

const clock = { now: (): Date => new Date('2026-11-10T00:00:00Z') };

const viewOf = ({ code }: ErrorObject): string => code ?? 'none';

describe('refusalsOf', () => {
  it('draws each error object in the order sent, with the pointer it names or null', async () => {
    const error = await errorOf(
      Response.json(
        {
          errors: [
            { status: '422', code: 'post.body_length_invalid', source: { pointer: '/data/attributes/body' } },
            { status: '422', code: 'post.media_limit_exceeded' },
          ],
        },
        { status: 422 },
      ),
      clock,
    );

    expect(refusalsOf(error, viewOf, 'failed')).toEqual([
      { pointer: '/data/attributes/body', view: 'post.body_length_invalid' },
      { pointer: null, view: 'post.media_limit_exceeded' },
    ]);
  });

  it('is one failure pointing at nothing for a request that never arrived', () => {
    expect(refusalsOf(new TypeError('Failed to fetch'), viewOf, 'failed')).toEqual([{ pointer: null, view: 'failed' }]);
  });

  it('is one failure pointing at nothing for an answer with no error object', async () => {
    const error = await errorOf(new Response(null, { status: 502 }), clock);

    expect(refusalsOf(error, viewOf, 'failed')).toEqual([{ pointer: null, view: 'failed' }]);
  });
});

describe('refusalsByField', () => {
  const FIELD_OF_POINTER = {
    '/data/attributes/name': 'name',
    '/data/attributes/costs': 'entryCost',
    // A member two fields write, which a refusal of the member marks both of.
    '/data/attributes/position': ['latitude', 'longitude'],
  } as const;

  it('puts each refusal on every field its pointer names, the first of two on one field, and the rest above', () => {
    const placed = refusalsByField(
      [
        { pointer: '/data/attributes/name', key: 'errors.textTooLong' },
        { pointer: '/data/attributes/costs', key: 'errors.costInvalid' },
        { pointer: '/data/attributes/name', key: 'errors.failed' },
        { pointer: '/data/attributes/position', key: 'errors.positionInvalid' },
        // A member the map does not hold, such as one the form does not draw.
        { pointer: '/data/attributes/description', key: 'errors.textBlank' },
        // The parent of a member an update left out, which names no field.
        { pointer: '/data/attributes', key: 'errors.memberMissing' },
        { pointer: null, key: 'errors.timeZoneInvalid' },
      ],
      FIELD_OF_POINTER,
      ({ key }) => key,
    );

    expect(placed).toEqual({
      fields: {
        name: 'errors.textTooLong',
        entryCost: 'errors.costInvalid',
        latitude: 'errors.positionInvalid',
        longitude: 'errors.positionInvalid',
      },
      above: ['errors.textBlank', 'errors.memberMissing', 'errors.timeZoneInvalid'],
    });
  });

  it('reads no pointer off the map prototype', () => {
    const placed = refusalsByField([{ pointer: 'toString', key: 'errors.failed' }], FIELD_OF_POINTER, ({ key }) => key);

    expect(placed).toEqual({ fields: {}, above: ['errors.failed'] });
  });
});
