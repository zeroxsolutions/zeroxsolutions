import { decode } from '../codec.js';

/**
 * Every fixture id's suffix up to its tail. It decodes to `0199a1f4-0400-7000-8000-`: a uuid v7 timestamp, the
 * version nibble `7` and the variant bits `10`. The tail spans the uuid's last 60 bits, all below the variant, so
 * every tail of twelve base32 characters decodes, which a head of the caller's choosing would not promise.
 */
const FIXTURE_ID_HEAD = '01k6gz8100e008';

/** The four letters Crockford base32 leaves out, each as the digit or letter it reads as. */
const CROCKFORD_READING: Readonly<Record<string, string>> = { i: '1', l: '1', o: '0', u: 'v' };

/** The twelve characters that end fixture `key`'s id. @throws RangeError for a key {@link fixtureId} refuses */
function fixtureIdTail(key: number | string): string {
  if (typeof key === 'number') {
    if (!Number.isSafeInteger(key) || key < 0 || key >= 10 ** 12) {
      throw new RangeError(`A fixture id number is a non-negative integer below 10^12: ${key}`);
    }
    return String(key).padStart(12, '0');
  }
  if (!/^[0-9a-z]{1,12}$/.test(key)) {
    throw new RangeError(`A fixture id word is 1 to 12 lowercase letters and digits: ${JSON.stringify(key)}`);
  }
  return key.replaceAll(/[ilou]/g, (letter) => CROCKFORD_READING[letter] ?? letter).padStart(12, '0');
}

/**
 * Fixture `key`'s id under `prefix`, one `decode(prefix, id)` accepts: `fixtureId('place', 1)` is
 * `place_01k6gz8100e008000000000001`, `fixtureId('place', 'lake')` is `place_01k6gz8100e008000000001ake`.
 *
 * A number's tail is its decimal digits, and a word's swaps `i` and `l` for `1`, `o` for `0` and `u` for `v`, so
 * two keys can spell one id: `1`, `'1'`, `'i'` and `'l'` all end in `000000000001`.
 *
 * @param key - a non-negative integer below 10^12, or a word of 1 to 12 lowercase letters and digits
 * @throws RangeError for any other key
 * @throws TypeIdMalformed for a prefix TypeID refuses
 */
export function fixtureId<const P extends string>(prefix: P, key: number | string): `${P}_${string}` {
  const id: `${P}_${string}` = `${prefix}_${FIXTURE_ID_HEAD}${fixtureIdTail(key)}`;
  decode(prefix, id);
  return id;
}

/**
 * The id under `prefix` that ends as `id` does, for a fixture row named after the row it belongs to.
 *
 * @throws TypeIdMalformed where `id` does not end in a 26-character TypeID suffix, or `prefix` is refused
 */
export function relatedFixtureId<const P extends string>(prefix: P, id: string): `${P}_${string}` {
  const related: `${P}_${string}` = `${prefix}_${id.slice(-26)}`;
  decode(prefix, related);
  return related;
}
