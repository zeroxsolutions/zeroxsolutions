import { exceptionOf } from './exception-record.js';

class QuotaExceeded extends Error {
  constructor() {
    super('over quota');
    this.name = 'QuotaExceeded';
  }
}

describe('exceptionOf', () => {
  it("carries an error's name and message", () => {
    expect(exceptionOf(new QuotaExceeded())).toEqual({
      'exception.type': 'QuotaExceeded',
      'exception.message': 'over quota',
    });
  });

  it('leaves the message out where the error has an empty one', () => {
    const attributes = exceptionOf(new Error(''));

    expect(attributes).toEqual({ 'exception.type': 'Error' });
    expect(attributes).not.toHaveProperty('exception.message');
  });

  it('reads the message of a thrown object that is not an Error', () => {
    expect(exceptionOf({ message: 'rejected' })).toEqual({
      'exception.type': 'object',
      'exception.message': 'rejected',
    });
  });

  it('takes a thrown string as its own message', () => {
    expect(exceptionOf('boom')).toEqual({ 'exception.type': 'string', 'exception.message': 'boom' });
  });

  it.each([
    ['a number', 42, 'number'],
    ['null', null, 'object'],
    ['an object whose message is not a string', { message: 7 }, 'object'],
  ])('carries the type alone for %s', (_, thrown, expected) => {
    expect(exceptionOf(thrown)).toEqual({ 'exception.type': expected });
  });
});
