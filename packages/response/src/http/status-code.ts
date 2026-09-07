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

/** The `code` for a failure carrying none of its own; a status this table omits falls back to `http_error`. */
export function codeForStatus(status: number): string {
  return CODE_BY_STATUS[status] ?? 'http_error';
}
