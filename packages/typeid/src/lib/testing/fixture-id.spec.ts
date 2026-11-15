import { decode } from '../codec.js';
import { TypeIdMalformed } from '../errors.js';
import { fixtureId, relatedFixtureId } from './fixture-id.js';

describe('fixtureId', () => {
  it('spells a number and a word into the tail the docblock names', () => {
    expect(fixtureId('place', 1)).toBe('place_01k6gz8100e008000000000001');
    expect(fixtureId('place', 'lake')).toBe('place_01k6gz8100e008000000001ake');
  });

  it.each([
    ['the smallest number', 0],
    ['the largest number', 999_999_999_999],
    ['the largest word', 'zzzzzzzzzzzz'],
    ['a word holding each letter Crockford base32 leaves out', 'louis'],
  ])('builds an id decode accepts as a uuid v7 for %s', (_, key) => {
    const uuid = decode('place', fixtureId('place', key));

    expect(uuid[14]).toBe('7');
  });

  it('builds a different id for each number, in the order of the numbers', () => {
    const first = fixtureId('place', 1);
    const second = fixtureId('place', 2);

    expect(first).not.toBe(second);
    expect([second, first].sort()).toEqual([first, second]);
  });

  it.each([
    ['a negative number', -1],
    ['a fraction', 1.5],
    ['a number of thirteen digits', 10 ** 12],
    ['NaN', Number.NaN],
    ['an empty word', ''],
    ['a word of thirteen characters', 'thirteenchars'],
    ['a word holding a capital', 'Lake'],
    ['a word holding a hyphen', 'la-ke'],
  ])('refuses %s with a RangeError', (_, key) => {
    expect(() => fixtureId('place', key)).toThrow(RangeError);
  });

  it('refuses a prefix TypeID refuses with TypeIdMalformed', () => {
    expect(() => fixtureId('Place', 1)).toThrow(TypeIdMalformed);
  });
});

describe('relatedFixtureId', () => {
  it('ends as the id it is named after, and decodes under its own prefix', () => {
    const trip = fixtureId('trip', 'lake');

    const photo = relatedFixtureId('photo', trip);

    expect(photo).toBe(`photo_${trip.slice(-26)}`);
    expect(decode('photo', photo)).toBe(decode('trip', trip));
  });

  it('refuses an id that does not end in a TypeID suffix with TypeIdMalformed', () => {
    expect(() => relatedFixtureId('photo', 'trip_123')).toThrow(TypeIdMalformed);
  });
});
