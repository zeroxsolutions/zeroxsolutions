const CODE_BY_STATUS: Readonly<Record<number, string>> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  422: 'unprocessable_entity',
  500: 'internal_server_error',
  502: 'bad_gateway',
};

/**
 * The `code` for a failure that carries none of its own - a `HTTPException` raised by a route or by
 * Hono itself. Falls back to `http_error` rather than inventing a name, so an unlisted status stays
 * distinguishable from one this table actually covers.
 */
export function codeForStatus(status: number): string {
  return CODE_BY_STATUS[status] ?? 'http_error';
}
