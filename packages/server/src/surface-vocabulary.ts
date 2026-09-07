/** What every code a surface renders is prefixed with, so one surface answers in one vocabulary. */
export interface SurfaceVocabulary {
  /**
   * The transport's own namespace - `api`, `back_office` - prefixed onto every code these handlers mint.
   *
   * Required rather than defaulted: a handler answering `bad_request` beside a route map answering
   * `api.place.not_found` publishes two vocabularies, and a client cannot tell which surface spoke.
   */
  namespace: string;
}
