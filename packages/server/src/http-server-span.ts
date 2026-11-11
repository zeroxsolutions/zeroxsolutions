/** The part of a runtime's span {@link recordHttpServerSpan} writes; Workers' span satisfies it. */
export interface RequestSpan {
  updateName(name: string): unknown;
  setAttribute(key: string, value: string): unknown;
  setStatus(status: { code: 'error' }): unknown;
}

/** What a framework adapter reads off a request once its answer exists. */
export interface HttpServerAnswer {
  readonly method: string;
  /** The matched route's template, mount prefix included; omit it where no route matched. */
  readonly route?: string;
  readonly status: number;
}

/**
 * Records an answered request on its server span, whatever framework served it: names the span
 * `<METHOD> <route template>` and sets `http.route` to the template, and marks a 5xx answer as an error with its
 * status as `error.type`. A 4xx answer leaves the span's status unset. Where `route` is omitted the name is the
 * method alone and `http.route` is not set.
 *
 * A framework's adapter reads the method, the route and the status from its own request and calls this, so the
 * naming rule is written once.
 */
export function recordHttpServerSpan(span: RequestSpan, answer: HttpServerAnswer): void {
  span.updateName(answer.route ? `${answer.method} ${answer.route}` : answer.method);
  if (answer.route) span.setAttribute('http.route', answer.route);
  if (answer.status >= 500) {
    span.setAttribute('error.type', String(answer.status));
    span.setStatus({ code: 'error' });
  }
}
