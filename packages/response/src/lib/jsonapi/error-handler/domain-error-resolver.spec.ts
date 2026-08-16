import { createDomainErrorResolver, defineErrorMap } from './domain-error-resolver.js';

class ThingNotFound extends Error {
  constructor() {
    super('Thing not found.');
  }
}

class ThingConflict extends Error {
  constructor() {
    super('Thing already exists.');
  }
}

/** Not registered — stands in for a programming bug or a forgotten registration. */
class UnmappedFailure extends Error {}

describe('defineErrorMap', () => {
  it('builds a Map keyed on the error class', () => {
    const map = defineErrorMap([[ThingNotFound, { status: 404, title: 'Not Found', code: 'thing.not_found' }]]);
    expect(map.get(ThingNotFound)).toEqual({ status: 404, title: 'Not Found', code: 'thing.not_found' });
  });
});

describe('createDomainErrorResolver', () => {
  const resolve = createDomainErrorResolver(
    defineErrorMap([
      [ThingNotFound, { status: 404, title: 'Not Found', code: 'thing.not_found' }],
      [ThingConflict, { status: 409, title: 'Conflict' }], // no code — a transport that omits codes
    ]),
  );

  it('resolves a registered error to its mapped status + a JSON:API error object', () => {
    expect(resolve(new ThingNotFound())).toEqual({
      status: 404,
      errors: [{ status: '404', code: 'thing.not_found', title: 'Not Found', detail: 'Thing not found.' }],
    });
  });

  it('omits the wire code when the registry entry declares none', () => {
    const resolved = resolve(new ThingConflict());
    expect(resolved).toEqual({
      status: 409,
      errors: [{ status: '409', title: 'Conflict', detail: 'Thing already exists.' }],
    });
    expect(resolved?.errors[0]).not.toHaveProperty('code');
  });

  it('returns undefined for an unregistered error type (→ generic 500 at the handler)', () => {
    expect(resolve(new UnmappedFailure('boom'))).toBeUndefined();
  });

  it('discriminates by exact constructor identity, not by message or ancestry', () => {
    // A plain Error with the same message as a registered one is still unregistered.
    expect(resolve(new Error('Thing not found.'))).toBeUndefined();
  });
});
