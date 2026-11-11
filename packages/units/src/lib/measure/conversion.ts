/**
 * Distance, temperature and weight, converted on the device.
 *
 * These ratios are definitions rather than measurements: the international mile and the international
 * pound are both exact. There is nothing to fetch and nothing to keep fresh, so a conversion works with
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

/** The temperature scales, in the order a reader is offered them. */
export const TEMPERATURE_UNITS = ['celsius', 'fahrenheit'] as const;

/** The weight units, in the order a reader is offered them. */
export const WEIGHT_UNITS = ['kilogram', 'pound'] as const;

export type DistanceUnit = (typeof DISTANCE_UNITS)[number];
export type TemperatureUnit = (typeof TEMPERATURE_UNITS)[number];
export type WeightUnit = (typeof WEIGHT_UNITS)[number];

/** Kilometres in one mile, exact by the 1959 international yard and pound agreement. */
const KILOMETRES_PER_MILE = 1.609344;

/** Kilograms in one pound, exact by the same agreement. */
const KILOGRAMS_PER_POUND = 0.45359237;

/** `value` in `from`, as a distance in `to`. */
export function convertDistance(value: number, from: DistanceUnit, to: DistanceUnit): number {
  if (from === to) return value;
  return from === 'mile' ? value * KILOMETRES_PER_MILE : value / KILOMETRES_PER_MILE;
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
