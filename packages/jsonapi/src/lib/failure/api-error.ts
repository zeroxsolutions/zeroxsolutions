import type { ErrorDocument } from '@zeroxsolutions/response/jsonapi';

/**
 * A non-2xx response, as the client that made the request holds it.
 *
 * The counterpart of `JsonApiError`, which a SERVER raises for its `onError` to render: this one
 * is what a caller throws once a response has already come back. `body` is null wherever the failing
 * tier emitted no document - a proxy, a gateway timeout, or an auth server with a shape of its own.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ErrorDocument | null,
  ) {
    super(`Request failed with status ${status}`);
    this.name = 'ApiError';
  }
}
