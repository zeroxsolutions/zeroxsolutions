import { describe, expect, it } from 'vitest';
import {
  DISTANCE_UNITS,
  LENGTH_UNITS,
  convertDistance,
  convertTemperature,
  convertWeight,
  type LengthUnit,
} from './conversion.js';

describe('convertDistance', () => {
  it('crosses at the exact international mile', () => {
    expect(convertDistance(1, 'mile', 'kilometer')).toBeCloseTo(1.609344, 9);
    expect(convertDistance(1.609344, 'kilometer', 'mile')).toBeCloseTo(1, 9);
  });

  it('answers the same number for the same unit', () => {
    expect(convertDistance(42.5, 'kilometer', 'kilometer')).toBe(42.5);
  });

  /** Metres in one of each unit, exact by definition: the foot and the mile by the 1959 agreement. */
  const METRES_IN_ONE: Record<LengthUnit, number> = { kilometer: 1000, meter: 1, mile: 1609.344, foot: 0.3048 };
  const orderedPairs = LENGTH_UNITS.flatMap((from) =>
    LENGTH_UNITS.filter((to) => to !== from).map((to): [LengthUnit, LengthUnit] => [from, to]),
  );

  it('converts between each of the twelve ordered pairs of length units', () => {
    expect(orderedPairs).toHaveLength(12);
  });

  it.each(orderedPairs)('converts 1 %s to the exact ratio in %s', (from, to) => {
    expect(convertDistance(1, from, to)).toBeCloseTo(METRES_IN_ONE[from] / METRES_IN_ONE[to]);
  });

  it('makes a mile 5280 feet and a kilometer 1000 meters', () => {
    expect(convertDistance(1, 'mile', 'foot')).toBeCloseTo(5280, 9);
    expect(convertDistance(1, 'kilometer', 'meter')).toBe(1000);
  });

  it.each(LENGTH_UNITS)('answers the input unchanged for %s to itself', (unit) => {
    expect(convertDistance(0.1, unit, unit)).toBe(0.1);
  });

  it('still offers a reader the kilometer and the mile alone, each of them a length unit', () => {
    expect(DISTANCE_UNITS).toEqual(['kilometer', 'mile']);
    for (const unit of DISTANCE_UNITS) expect(LENGTH_UNITS).toContain(unit);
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
