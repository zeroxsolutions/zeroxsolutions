/**
 * The stored form of a timestamp a table declares: ISO-8601 UTC with milliseconds and `Z`, the form the
 * base columns hold. SQLite orders text byte by byte, so the column orders as instants only while every
 * value in it has this form; every write of a declared timestamp goes through here.
 *
 * @param instant - the moment to store
 * @throws RangeError for an invalid date
 */
export function toStoredInstant(instant: Date): string {
  return instant.toISOString();
}
