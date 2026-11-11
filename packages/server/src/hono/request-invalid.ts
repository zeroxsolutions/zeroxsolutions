import type { ErrorObject } from '@zeroxsolutions/response';

/**
 * A request its route's own schema rejected, thrown by the validation hook so the app's one `onError` renders it.
 *
 * The package root does not list it: the hook is its only producer and the error handler its only reader.
 */
export class RequestInvalid extends Error {
  constructor(
    readonly status: 400 | 422,
    readonly errors: ErrorObject[],
  ) {
    super('The request does not match its route schema');
    this.name = 'RequestInvalid';
  }
}
