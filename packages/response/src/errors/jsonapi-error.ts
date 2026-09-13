import type { Meta } from '../primitives.js';
import type { ErrorLinks, ErrorSource } from './error-document.js';
import type { ErrorStatus } from './error-registry.js';

/** The fields required to throw a {@link JsonApiError} - a registry entry plus its `code` and context. */
export interface JsonApiErrorInit extends ErrorStatus {
  code: string;
  /** Human-readable, request-specific explanation; the error's `message` falls back to the title without one. */
  detail?: string;
  /** Where in the request the error originates. */
  source?: ErrorSource;
  /** A page about this occurrence, and a page about its type of problem. */
  links?: ErrorLinks;
  /** The data a client acts on that no other member carries. */
  meta?: Meta;
}

/** A throwable error carrying the members of a JSON:API error object, which `onError` renders into a document. */
export class JsonApiError extends Error {
  readonly status: number;
  readonly title: string;
  readonly code: string;
  readonly detail?: string;
  readonly source?: ErrorSource;
  readonly links?: ErrorLinks;
  readonly meta?: Meta;

  constructor(init: JsonApiErrorInit) {
    super(init.detail ?? init.title);
    this.name = 'JsonApiError';
    this.status = init.status;
    this.title = init.title;
    this.code = init.code;
    this.detail = init.detail;
    this.source = init.source;
    this.links = init.links;
    this.meta = init.meta;
  }
}
