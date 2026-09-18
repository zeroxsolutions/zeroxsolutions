/**
 * A request that resolved no caller, thrown by whatever guard establishes identity so the app's one
 * `onError` renders and logs it.
 *
 * A guard that answers the request itself writes a second spelling of 401 per surface, and the two drift:
 * one says `unauthenticated`, the next says `unauthorized`, for the same refusal.
 */
export class Unauthenticated extends Error {
  constructor(message = 'The request carries no authenticated caller') {
    super(message);
    this.name = 'Unauthenticated';
  }
}
