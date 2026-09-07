import { errorDocumentSchema } from './error-document.js';
import { BASE_ERROR_CODES } from './error-registry.js';
import { JsonApiError } from './jsonapi-error.js';
import { buildErrorDocument } from './build-error-document.js';

describe('buildErrorDocument', () => {
  it('renders a JsonApiError into a valid error document', () => {
    const err = new JsonApiError({
      code: 'NOT_FOUND',
      ...BASE_ERROR_CODES.NOT_FOUND,
      detail: 'Student stu_1 not found',
    });

    const doc = buildErrorDocument(err);

    expect(() => errorDocumentSchema.parse(doc)).not.toThrow();
    expect(doc.errors[0]).toMatchObject({
      status: '404',
      code: 'NOT_FOUND',
      title: 'Not Found',
      detail: 'Student stu_1 not found',
    });
  });

  it('omits detail when it only repeats the title', () => {
    const err = new JsonApiError({ code: 'FORBIDDEN', ...BASE_ERROR_CODES.FORBIDDEN });

    const [only] = buildErrorDocument(err).errors;

    expect(only.detail).toBeUndefined();
  });

  it('collects multiple field errors, each with its source pointer', () => {
    const doc = buildErrorDocument([
      { status: '422', code: 'INVALID', detail: 'Required', source: { pointer: '/data/attributes/name' } },
      { status: '422', code: 'INVALID', detail: 'Too long', source: { pointer: '/data/attributes/bio' } },
    ]);

    expect(doc.errors).toHaveLength(2);
    expect(doc.errors[1].source?.pointer).toBe('/data/attributes/bio');
  });
});
