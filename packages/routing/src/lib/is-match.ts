import { match } from 'path-to-regexp';

/**
 * Reports whether `path` matches the route `pattern` (full match, decoded segments).
 *
 * @param pattern - a path-to-regexp pattern
 *
 * @example
 * ```ts
 * isMatch('/students/:id', '/students/abc'); // true
 * isMatch('/students/:id', '/teachers/abc'); // false
 * ```
 */
export const isMatch = (pattern: string, path: string): boolean =>
  match(pattern, { decode: decodeURIComponent, end: true })(path) !== false;
