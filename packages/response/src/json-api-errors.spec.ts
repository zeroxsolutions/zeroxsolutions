import { z } from 'zod';
import { createDomainErrorResolver, defineErrorMap } from './domain-error-resolver.js';
import { toErrorObject } from './errors/to-error-document.js';
import { createJsonApiErrors } from './json-api-errors.js';
import type { Meta } from './primitives.js';

const API_CODES = ['api.place.not_found', 'api.place.held', 'api.upstream_failed'] as const;
const CATALOGUE_CODES = ['catalogue.place.not_found', 'catalogue.place.held'] as const;

const { error, translator, entry } = createJsonApiErrors(API_CODES);

const heldMetaSchema = z.object({ holders: z.array(z.string()) });

describe('createJsonApiErrors', () => {
  it('throws an answer as the error it renders', () => {
    const thrown = error({ status: 404, title: 'Not Found', code: 'api.place.not_found', detail: 'No place.' });

    expect(toErrorObject(thrown)).toStrictEqual({
      status: '404',
      code: 'api.place.not_found',
      title: 'Not Found',
      detail: 'No place.',
    });
  });

  it('translates a fronted service code into this transport answer, reading its meta', () => {
    const translate = translator(
      CATALOGUE_CODES,
      {
        'catalogue.place.held': {
          status: 409,
          title: 'Conflict',
          code: 'api.place.held',
          meta: (upstream): Meta | undefined => {
            const parsed = heldMetaSchema.safeParse(upstream);
            return parsed.success ? parsed.data : undefined;
          },
        },
      },
      { status: 502, title: 'Bad Gateway', code: 'api.upstream_failed' },
    );

    expect(
      toErrorObject(translate({ errors: [{ code: 'catalogue.place.held', meta: { holders: ['t1'] } }] })),
    ).toStrictEqual({
      status: '409',
      code: 'api.place.held',
      title: 'Conflict',
      meta: { holders: ['t1'] },
    });
    expect(toErrorObject(translate({ errors: [{ code: 'catalogue.place.not_found' }] }))).toStrictEqual({
      status: '502',
      code: 'api.upstream_failed',
      title: 'Bad Gateway',
    });
  });

  it('builds a domain map entry the resolver renders', () => {
    class PlaceMissing extends Error {
      readonly placeId = 'p1';
    }
    const resolve = createDomainErrorResolver(
      defineErrorMap([
        entry(PlaceMissing, {
          status: 404,
          title: 'Not Found',
          code: 'api.place.not_found',
          meta: (e) => ({ id: e.placeId }),
        }),
      ]),
    );

    expect(resolve(new PlaceMissing('gone'))?.errors[0]).toStrictEqual({
      status: '404',
      code: 'api.place.not_found',
      title: 'Not Found',
      detail: 'gone',
      meta: { id: 'p1' },
    });
  });
});
