import type { ErrorObject } from './error-document.js';

/** A resolved failure: the HTTP status to emit and the JSON:API error objects to render. */
export interface ResolvedError {
  status: number;
  errors: ErrorObject[];
}
