/** An exchange rate: one `from` is `rate` of `to`. */
export interface ExchangeRate {
  readonly from: string;
  readonly to: string;
  readonly rate: number;
}

/**
 * `rate`, the way round that puts a whole unit first.
 *
 * `1 USD = 25,940 VND`, never `1 VND = 0 USD`, which is what `1/25940` rounds to under Intl's default
 * three fraction digits: a wrong number drawn as if it were a fact.
 *
 * A rate of exactly one is left alone: inverting it would answer the same number with the two codes
 * swapped, which says nothing and reads as a bug.
 */
export function readableRate(rate: ExchangeRate): ExchangeRate {
  if (rate.rate >= 1) return rate;

  return { from: rate.to, to: rate.from, rate: 1 / rate.rate };
}
