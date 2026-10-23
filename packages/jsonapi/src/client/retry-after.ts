const DELAY_SECONDS = /^\d+$/;

const DAY_NAMES = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MONTH = `(${MONTHS.join('|')})`;

const TIME_OF_DAY = '(\\d{2}):(\\d{2}):(\\d{2})';

/** `Sun, 06 Nov 1994 08:49:37 GMT`: day, month, year, hour, minute, second. */
const IMF_FIXDATE = new RegExp(`^${DAY_NAMES}, (\\d{2}) ${MONTH} (\\d{4}) ${TIME_OF_DAY} GMT$`);

/** `Sunday, 06-Nov-94 08:49:37 GMT`: day, month, two-digit year, hour, minute, second. */
const RFC850_DATE = new RegExp(
  `^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\\d{2})-${MONTH}-(\\d{2}) ${TIME_OF_DAY} GMT$`,
);

/** `Sun Nov  6 08:49:37 1994`: month, day padded with a space, hour, minute, second, year. */
const ASCTIME_DATE = new RegExp(`^${DAY_NAMES} ${MONTH} ([ \\d]\\d) ${TIME_OF_DAY} (\\d{4})$`);

/** An HTTP-date's fields as the form wrote them, the year made whole. */
interface DateParts {
  year: number;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
}

/**
 * The instant an HTTP-date names, in any of the three forms RFC 9110 section 5.6.7 has a recipient accept, or null
 * where `value` is none of them or names no such day or time; a second of 60 is the leap second the RFC allows.
 * `now` places an RFC 850 date's two-digit year.
 */
function instantOf(value: string, now: Date): number | null {
  const parts = partsOf(value, now);
  if (parts === null) return null;

  const [day, hour, minute, second] = [parts.day, parts.hour, parts.minute, parts.second].map(Number);
  const month = MONTHS.indexOf(parts.month);
  if (hour > 23 || minute > 59 || second > 60) return null;

  const minuteStart = new Date(Date.UTC(parts.year, month, day, hour, minute));
  if (minuteStart.getUTCDate() !== day || minuteStart.getUTCMonth() !== month) return null;

  return minuteStart.getTime() + second * 1000;
}

/** The fields of whichever of the three forms `value` is, or null where it is none of them. */
function partsOf(value: string, now: Date): DateParts | null {
  const fixdate = IMF_FIXDATE.exec(value);
  if (fixdate) {
    const [, day, month, year, hour, minute, second] = fixdate;
    return { year: Number(year), month, day, hour, minute, second };
  }

  const rfc850 = RFC850_DATE.exec(value);
  if (rfc850) {
    const [, day, month, year, hour, minute, second] = rfc850;
    return { year: fullYearOf(Number(year), now), month, day, hour, minute, second };
  }

  const asctime = ASCTIME_DATE.exec(value);
  if (asctime) {
    const [, month, day, hour, minute, second, year] = asctime;
    return { year: Number(year), month, day: day.trim(), hour, minute, second };
  }

  return null;
}

/**
 * The year a two-digit year names: the one ending in those digits that is no more than fifty years after `now`,
 * which is how RFC 9110 section 5.6.7 has a recipient read an RFC 850 date.
 */
function fullYearOf(twoDigits: number, now: Date): number {
  const year = now.getUTCFullYear() - (now.getUTCFullYear() % 100) + twoDigits;

  return year > now.getUTCFullYear() + 50 ? year - 100 : year;
}

/**
 * The seconds a `Retry-After` value (RFC 9110 section 10.2.3) asks the caller to wait from `now`: delay-seconds as
 * they are, an HTTP-date as the whole seconds until it, rounded up and never below 0. Null where `value` is null or
 * is neither form.
 */
export function retryAfterSecondsOf(value: string | null, now: Date): number | null {
  if (value === null) return null;
  if (DELAY_SECONDS.test(value)) return Number(value);

  const instant = instantOf(value, now);

  return instant === null ? null : Math.max(0, Math.ceil((instant - now.getTime()) / 1000));
}
