import { describe, expect, it } from 'vitest';
import { readableRate } from './readable-rate.js';

describe('readableRate', () => {
  // 1 VND is 0.00003855 USD, which Intl's default three fraction digits draw as `0`. Flipped, the same
  // fact reads 1 USD = 25,940 VND.
  it('flips a rate below one, so a whole unit comes first', () => {
    expect(readableRate({ from: 'VND', to: 'USD', rate: 0.00003855 })).toEqual({
      from: 'USD',
      to: 'VND',
      rate: 1 / 0.00003855,
    });
  });

  it('leaves a rate above one the way round it was asked', () => {
    expect(readableRate({ from: 'USD', to: 'VND', rate: 25_940 })).toEqual({
      from: 'USD',
      to: 'VND',
      rate: 25_940,
    });
  });

  it('leaves a rate of exactly one alone, rather than inverting to the same number backwards', () => {
    expect(readableRate({ from: 'EUR', to: 'CHF', rate: 1 })).toEqual({ from: 'EUR', to: 'CHF', rate: 1 });
  });
});
