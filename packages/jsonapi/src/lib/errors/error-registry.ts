/** The default HTTP status and human-readable title carried by an error `code`. */
export interface ErrorCodeMeta {
  status: number;
  title: string;
}

/** A lookup from an error `code` to its `{ status, title }`. */
export type ErrorRegistry = Record<string, ErrorCodeMeta>;

/**
 * The base error codes every service shares (migrated from `@zeroxsolutions/common`'s `BaseCode`),
 * each mapped to its HTTP status and title. Domains extend these via {@link createErrorRegistry}.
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

/**
 * Merges a domain's own error codes onto the shared base codes.
 *
 * @param domainCodes - the domain-specific `code → { status, title }` entries
 */
export function createErrorRegistry(domainCodes: ErrorRegistry = {}): ErrorRegistry {
  return { ...BASE_ERROR_CODES, ...domainCodes };
}
