import { errorDocumentSchema, type ErrorDocument } from '@zeroxsolutions/response';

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

/**
 * The {@link ApiError} a refused response yields: its status, and the error document its body holds, every error
 * object kept in the order the server sent them.
 *
 * Reads the body once, so the response must not have been read before; a caller that needs the body for anything
 * else hands this a clone. `body` is null where the body is no JSON, such as a proxy's HTML page or an empty body,
 * and where it is JSON but no error document. It never rejects.
 *
 * @example
 * if (!response.ok) throw await apiErrorOf(response);
 */
export async function apiErrorOf(response: { readonly status: number; json(): Promise<unknown> }): Promise<ApiError> {
  const document = errorDocumentSchema.safeParse(await response.json().catch(() => null));

  return new ApiError(response.status, document.success ? document.data : null);
}
