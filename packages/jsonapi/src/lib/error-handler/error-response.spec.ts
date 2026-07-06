import { errorDocumentSchema } from '../errors/error-document.js';
import { errorResponse } from './error-response.js';

describe('errorResponse', () => {
  it('describes an errors[] JSON:API response for the OpenAPI document', () => {
    const response = errorResponse('Authentication required');

    expect(response.description).toBe('Authentication required');
    expect(response.content['application/vnd.api+json'].schema).toBe(errorDocumentSchema);
  });
});
