/**
 * `segment` escaped to stand as one path segment, for a route's builder and for a path param handed to a
 * client that puts params into its URL as given, as hono's `hc` does. A segment holding `/` or `..` then
 * stays one segment rather than naming another route, and `?`, `#` and `%` stay part of it.
 *
 * The segment keeps its type: escaping leaves letters, digits, `_`, `-` and `.` as they are, so an id typed
 * as a template such as `` `trip_${string}` `` still matches it. The type alone never stands in for the
 * escape, since that template accepts `trip_../x` too.
 *
 * @example
 * ```ts
 * pathSegment('trip_../x'); // 'trip_..%2Fx'
 * ```
 */
export function pathSegment<S extends string>(segment: S): S {
  return encodeURIComponent(segment) as S;
}
