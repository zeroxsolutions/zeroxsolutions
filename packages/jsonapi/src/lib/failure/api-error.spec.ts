import { ApiError } from './api-error.js';

const document = { errors: [{ status: '403', code: 'forbidden', title: 'Forbidden' }] };

describe('ApiError', () => {
  it('carries the response status and the document it came with', () => {
    const error = new ApiError(403, document);

    expect(error.status).toBe(403);
    expect(error.body).toBe(document);
  });

  it('names the status in the message, which is what an unhandled rejection prints', () => {
    expect(new ApiError(500, null).message).toBe('Request failed with status 500');
  });

  it('survives a throw as itself, so a catch can narrow on it', () => {
    // `extends Error` only narrows under a modern target - down-levelled, the prototype chain is lost.
    try {
      throw new ApiError(404, null);
    } catch (caught) {
      expect(caught).toBeInstanceOf(ApiError);
      expect(caught).toBeInstanceOf(Error);
      expect((caught as ApiError).name).toBe('ApiError');
    }
  });

  it('holds a null body, which is what a failing tier that emitted no document leaves', () => {
    expect(new ApiError(502, null).body).toBeNull();
  });
});
