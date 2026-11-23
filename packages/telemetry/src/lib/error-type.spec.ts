import { errorType } from './error-type.js';

class QuotaExceeded extends Error {
  constructor() {
    super('over quota');
    this.name = 'QuotaExceeded';
  }
}

class Unnamed extends Error {}

describe('errorType', () => {
  it('types an error by the name it set, which a minified class name does not change', () => {
    expect(errorType(new QuotaExceeded())).toBe('QuotaExceeded');
  });

  it('types a built-in error by its name', () => {
    expect(errorType(new RangeError('out of range'))).toBe('RangeError');
  });

  it('types an error class that never set its name by the name it inherited, not by the class', () => {
    expect(errorType(new Unnamed('x'))).toBe('Error');
  });

  it.each([
    ['a string', 'boom', 'string'],
    ['a number', 42, 'number'],
    ['undefined', undefined, 'undefined'],
    ['null', null, 'object'],
    ['a plain object, even one carrying a name', { name: 'Spoofed' }, 'object'],
    ['an object with no prototype', Object.create(null), 'object'],
  ])('types %s that is not an Error by its typeof', (_, thrown, expected) => {
    expect(errorType(thrown)).toBe(expected);
  });
});
