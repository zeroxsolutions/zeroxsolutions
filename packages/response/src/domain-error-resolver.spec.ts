import { createDomainErrorResolver, defineErrorMap, errorEntry } from './domain-error-resolver.js';

class ThingNotFound extends Error {
  constructor() {
    super('Thing not found.');
  }
}

/** Carries the request slot it refused, the way a query parser's error carries the parameter it read. */
class ThingRefused extends Error {
  constructor(readonly parameter: string) {
    super(`The parameter "${parameter}" was refused.`);
  }
}

/** Carries the data a client acts on, the way a trip that cannot shrink names the days still planned. */
class ThingStillHeld extends Error {
  constructor(readonly holders: readonly string[]) {
    super('The thing is still held.');
  }
}

/** Carries the value it refused, the way a slug parser's error carries the input it read. */
class SlugInvalid extends Error {
  constructor(readonly value: string) {
    super(`The slug "${value}" is invalid.`);
  }
}

/** A subclass of a mapped class. */
class ThingNotFoundAgain extends ThingNotFound {}

/** Not registered - stands in for a programming bug or a forgotten registration. */
class UnmappedFailure extends Error {}

const resolve = createDomainErrorResolver(
  defineErrorMap([
    errorEntry(ThingNotFound, { status: 404, title: 'Not Found', code: 'thing.not_found' }),
    errorEntry(ThingRefused, {
      status: 400,
      title: 'Bad Request',
      code: 'thing.refused',
      source: ({ parameter }) => ({ parameter }),
    }),
    errorEntry(ThingStillHeld, {
      status: 409,
      title: 'Conflict',
      code: 'thing.still_held',
      links: { type: 'https://example.com/problems/still-held' },
      meta: ({ holders }) => ({ holders: [...holders] }),
    }),
    errorEntry(SlugInvalid, {
      status: 422,
      title: 'Slug Invalid',
      code: 'x.slug_invalid',
      logged: (e) => ({ value: e.value }),
    }),
  ]),
);

describe('createDomainErrorResolver', () => {
  it('renders a mapped error with its message as detail, and no member its answer leaves out', () => {
    expect(resolve(new ThingNotFound())).toStrictEqual({
      status: 404,
      errors: [{ status: '404', code: 'thing.not_found', title: 'Not Found', detail: 'Thing not found.' }],
    });
  });

  it('renders the request slot an answer reads off the error under `source`', () => {
    expect(resolve(new ThingRefused('sort'))?.errors[0]).toStrictEqual({
      status: '400',
      code: 'thing.refused',
      title: 'Bad Request',
      detail: 'The parameter "sort" was refused.',
      source: { parameter: 'sort' },
    });
  });

  it('renders the links an answer declares, and the data it reads off the error under `meta`', () => {
    expect(resolve(new ThingStillHeld(['a', 'b']))?.errors[0]).toStrictEqual({
      links: { type: 'https://example.com/problems/still-held' },
      status: '409',
      code: 'thing.still_held',
      title: 'Conflict',
      detail: 'The thing is still held.',
      meta: { holders: ['a', 'b'] },
    });
  });

  it('carries the fields an entry logs, read off the error', () => {
    const result = resolve(new SlugInvalid('Hello World'));

    expect(result?.logged).toStrictEqual({ value: 'Hello World' });
    expect(result?.errors[0]?.detail).toBe('The slug "Hello World" is invalid.');
  });

  it('carries no logged member for an entry without the hook', () => {
    expect('logged' in (resolve(new ThingNotFound()) ?? {})).toBe(false);
  });

  it('answers undefined for a class the map does not name, so the handler renders a 500', () => {
    expect(resolve(new UnmappedFailure('boom'))).toBeUndefined();
  });

  it('answers undefined for a subclass of a mapped class, because the lookup is identity', () => {
    expect(resolve(new ThingNotFoundAgain())).toBeUndefined();
  });
});

describe('defineErrorMap', () => {
  it('takes an entry only as errorEntry builds it, and an answer only with a code', () => {
    // @ts-expect-error - a tuple is not an entry
    assertType(defineErrorMap([[ThingNotFound, { status: 404, title: 'Not Found', code: 'thing.not_found' }]]));
    // @ts-expect-error - an answer without a code publishes a failure a client cannot switch on
    assertType(errorEntry(ThingNotFound, { status: 404, title: 'Not Found' }));
  });
});
