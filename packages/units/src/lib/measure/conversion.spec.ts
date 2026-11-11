import { describe, expect, it } from 'vitest';
import { convertDistance, convertTemperature, convertWeight } from './conversion.js';

describe('convertDistance', () => {
  it('crosses at the exact international mile', () => {
    expect(convertDistance(1, 'mile', 'kilometer')).toBeCloseTo(1.609344, 9);
    expect(convertDistance(1.609344, 'kilometer', 'mile')).toBeCloseTo(1, 9);
  });

  it('answers the same number for the same unit', () => {
    expect(convertDistance(42.5, 'kilometer', 'kilometer')).toBe(42.5);
  });
});

describe('convertTemperature', () => {
  // 0 is falsy, so a short-circuit on the value answers 0 F for freezing point.
  it('converts freezing point rather than treating zero as nothing to do', () => {
    expect(convertTemperature(0, 'celsius', 'fahrenheit')).toBe(32);
    expect(convertTemperature(32, 'fahrenheit', 'celsius')).toBe(0);
  });

  it('converts a negative, and crosses itself at minus forty', () => {
    expect(convertTemperature(-40, 'celsius', 'fahrenheit')).toBe(-40);
    expect(convertTemperature(-40, 'fahrenheit', 'celsius')).toBe(-40);
  });

  it('converts a warm day', () => {
    expect(convertTemperature(28, 'celsius', 'fahrenheit')).toBeCloseTo(82.4, 9);
  });

  it('answers the same number for the same scale', () => {
    expect(convertTemperature(0, 'celsius', 'celsius')).toBe(0);
  });
});

describe('convertWeight', () => {
  it('crosses at the exact international pound', () => {
    expect(convertWeight(1, 'pound', 'kilogram')).toBeCloseTo(0.45359237, 11);
    expect(convertWeight(0.45359237, 'kilogram', 'pound')).toBeCloseTo(1, 9);
  });

  it('converts a baggage allowance', () => {
    expect(convertWeight(23, 'kilogram', 'pound')).toBeCloseTo(50.70632, 5);
  });

  it('answers the same number for the same unit', () => {
    expect(convertWeight(23, 'kilogram', 'kilogram')).toBe(23);
  });
});
