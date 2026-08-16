/** The default HTTP status and human-readable title carried by an error `code`. */
export interface ErrorCodeMeta {
  status: number;
  title: string;
}

/** A lookup from an error `code` to its `{ status, title }`. */
export type ErrorRegistry = Record<string, ErrorCodeMeta>;

/**
 * The framework error codes every service shares — the transport-level HTTP failures (content
 * negotiation, an unhandled 500) that `JsonApiError` and the central handler render by status, *not*
 * domain errors. A domain error is a plain `Error` subclass mapped to the wire by its TYPE at the
 * transport (see `defineErrorMap` / `createDomainErrorResolver`), never by a shared code table.
 */
export const BASE_ERROR_CODES = {
  BAD_REQUEST: { status: 400, title: 'Bad Request' },
  UNAUTHORIZED: { status: 401, title: 'Unauthorized' },
  FORBIDDEN: { status: 403, title: 'Forbidden' },
  NOT_FOUND: { status: 404, title: 'Not Found' },
  NOT_ACCEPTABLE: { status: 406, title: 'Not Acceptable' },
  CONFLICT: { status: 409, title: 'Conflict' },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, title: 'Unsupported Media Type' },
  UNPROCESSABLE_ENTITY: { status: 422, title: 'Unprocessable Entity' },
  INTERNAL_SERVER_ERROR: { status: 500, title: 'Internal Server Error' },
} as const satisfies ErrorRegistry;
