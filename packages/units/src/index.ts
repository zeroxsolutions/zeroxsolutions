/** Money in its smallest unit and a rate read the right way round; distance, temperature and weight converted. */
export { majorUnits, minorUnitDigits, minorUnits } from './lib/money/minor-unit.js';
export { readableRate } from './lib/money/readable-rate.js';
export type { ExchangeRate } from './lib/money/readable-rate.js';
export {
  DISTANCE_UNITS,
  LENGTH_UNITS,
  TEMPERATURE_UNITS,
  WEIGHT_UNITS,
  convertDistance,
  convertTemperature,
  convertWeight,
} from './lib/measure/conversion.js';
export type { DistanceUnit, LengthUnit, TemperatureUnit, WeightUnit } from './lib/measure/conversion.js';
export { heldUnit } from './lib/measure/held-unit.js';
