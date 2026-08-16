import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ApiError } from './api-error.js';

/**
 * A failure whose wire answer is already decided - raised where the status and `code` are known at the
 * throw site rather than derived from an error type: a guard refusing a caller, or the gateway
 * re-emitting the body a fronted service returned.
 */
export class HttpError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly body: ApiError,
  ) {
    super(body.message);
    this.name = 'HttpError';
  }
}
