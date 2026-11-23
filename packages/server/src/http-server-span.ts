import type { ISpan } from '@zeroxsolutions/telemetry';

/** What a framework adapter reads off a request once its answer exists. */
export interface HttpServerAnswer {
  readonly method: string;
  /** The matched route's template, mount prefix included; omit it where no route matched. */
  readonly route?: string;
  readonly status: number;
}

/**
 * Records an answered request on its server span, whatever framework served it: names the span
 * `<METHOD> <route template>` and sets `http.route` to the template, and fails a 5xx answer with its status as
 * `error.type`. A 4xx answer leaves the span unfailed. Where `route` is omitted the name is the method alone and
 * `http.route` is not set.
 *
 * A framework's adapter reads the method, the route and the status from its own request and calls this, so the
 * naming rule is written once.
 */
export function recordHttpServerSpan(span: ISpan, answer: HttpServerAnswer): void {
  span.rename(answer.route ? `${answer.method} ${answer.route}` : answer.method);
  if (answer.route) span.setAttribute('http.route', answer.route);
  if (answer.status >= 500) span.fail(String(answer.status));
}
