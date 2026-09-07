import { createDomainErrorResolver, defineErrorMap, errorEntry } from './domain-error-resolver.js';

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

/** Carries the request slot it refused, the way a query parser's error carries the parameter it read. */
class ThingRefused extends Error {
  constructor(readonly parameter: string) {
    super(`The parameter "${parameter}" was refused.`);
  }
}

/** Not registered - stands in for a programming bug or a forgotten registration. */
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
      [ThingConflict, { status: 409, title: 'Conflict' }], // no code - a transport that omits codes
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
    expect(resolve(new Error('Thing not found.'))).toBeUndefined();
  });

  it('renders no `source` for an entry that declares none', () => {
    expect(resolve(new ThingNotFound())?.errors[0]).not.toHaveProperty('source');
  });
});

describe('an entry that names the request slot it blames', () => {
  const resolve = createDomainErrorResolver(
    defineErrorMap([
      errorEntry(ThingRefused, {
        status: 400,
        title: 'Bad Request',
        code: 'thing.refused',
        source: ({ parameter }) => ({ parameter }),
      }),
    ]),
  );

  it('renders it under `source`, so a client reads the slot rather than parsing `detail`', () => {
    expect(resolve(new ThingRefused('sort'))?.errors[0]).toEqual({
      status: '400',
      code: 'thing.refused',
      title: 'Bad Request',
      detail: 'The parameter "sort" was refused.',
      source: { parameter: 'sort' },
    });
  });
});
