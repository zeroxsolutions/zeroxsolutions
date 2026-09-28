import { JSON_API_MEDIA_TYPE, toErrorDocument } from '@zeroxsolutions/response';
import type { NotFoundHandler } from 'hono';
import { errorObjectByStatus } from './error-handler.js';
import type { SurfaceVocabulary } from './surface-vocabulary.js';

/** The `notFound` handler a JSON:API surface installs, so a route nobody declared answers an error document. */
export function jsonApiNotFound(options: SurfaceVocabulary): NotFoundHandler {
  return (c) =>
    c.body(JSON.stringify(toErrorDocument(errorObjectByStatus(new Error('Not Found'), 404, options.namespace))), 404, {
      'Content-Type': JSON_API_MEDIA_TYPE,
    });
}
