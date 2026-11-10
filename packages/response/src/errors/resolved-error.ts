import type { ErrorObject } from './error-document.js';

/** A resolved failure: the HTTP status to emit and the JSON:API error objects to render. */
export interface ResolvedError {
  status: number;
  errors: ErrorObject[];
  /** The fields of the handler's log line for this error - never sent to the client. */
  logged?: Record<string, unknown>;
}
