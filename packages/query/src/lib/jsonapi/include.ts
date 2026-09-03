/**
 * Parses a JSON:API `include` param (`"class,enrollments"`) into relationship paths - `undefined` where the parameter
 * was not sent, which is not the same request as one sent empty.
 *
 * The standard makes the difference load-bearing: supplying `include` means the response "MUST be a compound document
 * with an `included` key - even if that `included` key holds an empty array", while omitting it leaves the document
 * with no such key.
 */
export function parseInclude(include: string | undefined): string[] | undefined {
  if (include === undefined) return undefined;
  return include
    .split(',')
    .map((path) => path.trim())
    .filter(Boolean);
}
