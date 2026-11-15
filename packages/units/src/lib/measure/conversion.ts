/**
 * Distance, temperature and weight, converted on the device.
 *
 * These ratios are definitions rather than measurements: the international foot, mile and pound are
 * all exact. There is nothing to fetch and nothing to keep fresh, so a conversion works with
 * no network.
 *
 * Nothing here rounds. A caller decides how many digits it draws, and a function that rounded first would
 * take that decision away from it.
 *
 * Every unit is named by its ECMA-402 unit identifier, so a caller formats a converted value with
 * `Intl.NumberFormat`'s `unit` style under the same name.
 */

/** The distance units, in the order a reader is offered them. */
export const DISTANCE_UNITS = ['kilometer', 'mile'] as const;

/**
 * Every unit {@link convertDistance} takes, each system's units together: the two a reader picks between, and the
 * metre and the foot a screen draws a short distance in.
 */
export const LENGTH_UNITS = ['kilometer', 'meter', 'mile', 'foot'] as const;

/** The temperature scales, in the order a reader is offered them. */
export const TEMPERATURE_UNITS = ['celsius', 'fahrenheit'] as const;

/** The weight units, in the order a reader is offered them. */
export const WEIGHT_UNITS = ['kilogram', 'pound'] as const;

export type DistanceUnit = (typeof DISTANCE_UNITS)[number];
export type LengthUnit = (typeof LENGTH_UNITS)[number];
export type TemperatureUnit = (typeof TEMPERATURE_UNITS)[number];
export type WeightUnit = (typeof WEIGHT_UNITS)[number];

/** Metres in one of each length unit, the foot and the mile exact by the 1959 international agreement. */
const METRES_PER = { kilometer: 1000, meter: 1, mile: 1609.344, foot: 0.3048 } as const satisfies Record<
  LengthUnit,
  number
>;

/** Kilograms in one pound, exact by the same agreement. */
const KILOGRAMS_PER_POUND = 0.45359237;

/** `value` in `from`, as a distance in `to`. */
export function convertDistance(value: number, from: LengthUnit, to: LengthUnit): number {
  if (from === to) return value;
  return (value * METRES_PER[from]) / METRES_PER[to];
}

/**
 * `value` in `from`, as a temperature in `to`.
 *
 * The two scales share no zero, so this is the one conversion here that is not a ratio, and freezing
 * point is `0` in one and `32` in the other.
 */
export function convertTemperature(value: number, from: TemperatureUnit, to: TemperatureUnit): number {
  if (from === to) return value;
  return from === 'celsius' ? value * (9 / 5) + 32 : (value - 32) * (5 / 9);
}

/** `value` in `from`, as a weight in `to`. */
export function convertWeight(value: number, from: WeightUnit, to: WeightUnit): number {
  if (from === to) return value;
  return from === 'pound' ? value * KILOGRAMS_PER_POUND : value / KILOGRAMS_PER_POUND;
}
