/**
 * How many decimal places `currency` has, which is how far its minor unit sits below the major one.
 * This comes from the platform's own currency data (ISO 4217 through CLDR), so no currency is listed
 * here. The locale is left to the platform because the count does not depend on it.
 */
export function minorUnitDigits(currency: string): number {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 0;
}

/**
 * `amount`, an integer in `currency`'s smallest unit, in that currency's major unit, which is what a
 * person reads.
 *
 * Every surface that draws one stored amount divides through this, so two screens showing the same money
 * show the same figure. A figure divided by a hardcoded 100 reads 8,500 where the stored dong said 850,000.
 */
export function majorUnits(amount: number, currency: string): number {
  return amount / 10 ** minorUnitDigits(currency);
}

/**
 * `amount`'s digits either side of its decimal point, as the shortest decimal that reads back as the same number:
 * `1.005` is `1` and `005`, though the float it parses to sits a hair below it. The exponent JavaScript writes past
 * 1e21 and under 1e-6 is moved into the digits, so the split holds there too.
 */
function decimalDigitsOf(amount: number): { readonly whole: string; readonly fraction: string } {
  const [mantissa = '', exponent = '0'] = Math.abs(amount).toString().split('e');
  const [whole = '', fraction = ''] = mantissa.split('.');
  const digits = whole + fraction;
  const point = whole.length + Number(exponent);
  if (point <= 0) return { whole: '0', fraction: '0'.repeat(-point) + digits };
  if (point >= digits.length) return { whole: digits + '0'.repeat(point - digits.length), fraction: '' };

  return { whole: digits.slice(0, point), fraction: digits.slice(point) };
}

/**
 * `amount` as typed in `currency`'s major unit, carried down to the integer in its smallest unit: dong as typed,
 * dollars as cents. `null` where it cannot be carried exactly: an amount finer than the currency counts in, such as
 * 1.005 dollars or 1.5 yen, and one past the integers a number holds exactly.
 *
 * Counted on the amount's decimal digits rather than multiplied, because `1.005 * 100` is 100.49999999999999, which
 * rounding would send as 100.
 */
export function minorUnits(amount: number, currency: string): number | null {
  if (!Number.isFinite(amount)) return null;
  const places = minorUnitDigits(currency);
  const { whole, fraction } = decimalDigitsOf(amount);
  const significant = fraction.replace(/0+$/, '');
  if (significant.length > places) return null;
  const minor = Number(whole + significant.padEnd(places, '0'));
  if (!Number.isSafeInteger(minor)) return null;

  return amount < 0 ? -minor : minor;
}
