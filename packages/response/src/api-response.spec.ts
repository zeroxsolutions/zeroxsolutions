import { errorResponse, type RetryAfterHeader } from './index.js';

describe('errorResponse', () => {
  it('declares no header when no wait is given', () => {
    expect(errorResponse('Refused')).not.toHaveProperty('headers');
  });

  it('declares a required Retry-After in whole seconds, naming the wait it was given', () => {
    const header: RetryAfterHeader = {
      description: 'Seconds to wait before calling again: 10',
      required: true,
      schema: { type: 'integer', minimum: 1 },
    };

    expect(errorResponse('Over the ceiling', { retryAfterSeconds: 10 }).headers).toStrictEqual({
      'Retry-After': header,
    });
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuses %s seconds, which no Retry-After can carry',
    (retryAfterSeconds) => {
      expect(() => errorResponse('Over the ceiling', { retryAfterSeconds })).toThrow(RangeError);
    },
  );
});
