import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ApiError } from './api-error.js';

/** A failure whose status and `code` are known at the throw site rather than derived from its error type. */
export class HttpError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly body: ApiError,
  ) {
    super(body.message);
    this.name = 'HttpError';
  }
}
