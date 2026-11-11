import { describe, expect, it } from 'vitest';
import { majorUnits, minorUnits, minorUnitDigits } from './minor-unit.js';

describe("a currency's minor unit", () => {
  it.each([
    { currency: 'VND', digits: 0 },
    { currency: 'JPY', digits: 0 },
    { currency: 'USD', digits: 2 },
    { currency: 'EUR', digits: 2 },
    { currency: 'KWD', digits: 3 },
  ])('counts $digits decimal places for $currency', ({ currency, digits }) => {
    expect(minorUnitDigits(currency)).toBe(digits);
  });
});

describe('majorUnits', () => {
  it('leaves a currency with no minor unit alone, so dong is not divided by a hundred', () => {
    expect(majorUnits(2_540_000, 'VND')).toBe(2_540_000);
  });

  it('brings a two-digit currency up from its smallest unit', () => {
    expect(majorUnits(9996, 'USD')).toBe(99.96);
  });

  it('answers zero for zero, in either kind of currency', () => {
    expect(majorUnits(0, 'VND')).toBe(0);
    expect(majorUnits(0, 'USD')).toBe(0);
  });
});

describe('minorUnits', () => {
  it('takes dong as typed, since it has no minor unit', () => {
    expect(minorUnits(250_000, 'VND')).toBe(250_000);
  });

  it.each([
    { amount: 12.5, currency: 'USD', minor: 1250 },
    { amount: 1.01, currency: 'USD', minor: 101 },
    // Each of these multiplies by its scale to a float a hair off the whole number it names.
    { amount: 19.99, currency: 'USD', minor: 1999 },
    { amount: 70.07, currency: 'USD', minor: 7007 },
    { amount: 1.234, currency: 'KWD', minor: 1234 },
    { amount: -12.5, currency: 'USD', minor: -1250 },
  ])('carries $amount $currency down to exactly $minor', ({ amount, currency, minor }) => {
    expect(minorUnits(amount, currency)).toBe(minor);
  });

  it.each([
    // 1.005 * 100 is 100.49999999999999, which rounding would have sent as 100.
    { amount: 1.005, currency: 'USD' },
    { amount: 1.5, currency: 'JPY' },
    { amount: 0.1 + 0.2, currency: 'USD' },
    { amount: Number.NaN, currency: 'USD' },
    { amount: Number.POSITIVE_INFINITY, currency: 'USD' },
    { amount: 1e17, currency: 'USD' },
  ])(
    'answers null for $amount $currency, which no integer in its smallest unit holds exactly',
    ({ amount, currency }) => {
      expect(minorUnits(amount, currency)).toBeNull();
    },
  );

  it('reads back as the amount majorUnits started from', () => {
    expect(minorUnits(majorUnits(9996, 'USD'), 'USD')).toBe(9996);
  });

  it('carries an amount JavaScript writes with an exponent', () => {
    expect(minorUnits(1e-7, 'USD')).toBeNull();
    expect(minorUnits(1e21, 'VND')).toBeNull();
    expect(minorUnits(5e-2, 'USD')).toBe(5);
  });
});
