import type { ErrorSource } from './error-document.js';
import type { ErrorCodeMeta } from './error-registry.js';

/** The fields required to throw a {@link JsonApiError} — a registry entry plus its `code` and context. */
export interface JsonApiErrorInit extends ErrorCodeMeta {
  /** Machine-readable error code (the registry key). */
  code: string;
  /** Human-readable, request-specific explanation; falls back to the title. */
  detail?: string;
  /** Where in the request the error originates. */
  source?: ErrorSource;
}

/**
 * A throwable domain error carrying the members of a JSON:API error object. Services throw it instead
 * of shaping JSON; the transport's `onError` renders it into an error document.
 */
export class JsonApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly title: string;
  readonly source?: ErrorSource;

  constructor(init: JsonApiErrorInit) {
    super(init.detail ?? init.title);
    this.name = 'JsonApiError';
    this.code = init.code;
    this.status = init.status;
    this.title = init.title;
    if (init.source !== undefined) this.source = init.source;
  }
}
