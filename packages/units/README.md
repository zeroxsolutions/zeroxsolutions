# @zeroxsolutions/units

Money in its smallest unit, an exchange rate read with a whole unit first, and distance, temperature
and weight converted on the device.

Every function is pure. The currency data comes from the runtime's `Intl` (ISO 4217 through CLDR), and
the measurement ratios are exact definitions, so nothing here fetches, caches or goes stale. What a
rate is, and where it comes from, stays in the product.

## Install

```sh
pnpm add @zeroxsolutions/units
```

## Money

A stored amount is an integer in its currency's smallest unit: dong as they are, dollars as cents.

```ts
import { majorUnits, minorUnitDigits, minorUnits } from '@zeroxsolutions/units';

minorUnitDigits('USD'); // 2
minorUnitDigits('VND'); // 0
majorUnits(9996, 'USD'); // 99.96, what a person reads
minorUnits(19.99, 'USD'); // 1999, what a store keeps
minorUnits(1.005, 'USD'); // null: finer than a cent
```

`minorUnits` answers `null` for an amount it cannot carry exactly, rather than rounding it: a typed
`1.005` dollars is a mistake to show the person, not a cent to guess.

```ts
import { readableRate } from '@zeroxsolutions/units';

readableRate({ from: 'VND', to: 'USD', rate: 0.00003855 });
// { from: 'USD', to: 'VND', rate: 25940.33... }
```

`readableRate` flips a rate below one, so it reads `1 USD = 25,940 VND` rather than `1 VND = 0 USD`.

## Measures

```ts
import { convertDistance, convertTemperature, convertWeight, heldUnit, DISTANCE_UNITS } from '@zeroxsolutions/units';

convertDistance(1, 'mile', 'kilometer'); // 1.609344
convertDistance(500, 'meter', 'foot'); // 1640.419...
convertTemperature(0, 'celsius', 'fahrenheit'); // 32
convertWeight(23, 'kilogram', 'pound'); // 50.706...
heldUnit(storedPreference, DISTANCE_UNITS); // the stored unit if still offered, else 'kilometer'
```

Each unit is its ECMA-402 unit identifier, so `Intl.NumberFormat(locale, { style: 'unit', unit })`
formats a converted value under the same name. Nothing rounds; the caller decides how many digits it
draws.

`convertDistance` takes every `LENGTH_UNITS` member: the kilometer and the mile, and the meter and the foot a
screen draws a short distance in. `DISTANCE_UNITS` stays the kilometer and the mile, the two a reader picks
between, and each of them is a `LengthUnit`.
