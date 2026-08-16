/** Parses a JSON:API `include` param (`"class,enrollments"`) into relationship paths. */
export function parseInclude(include: string | undefined): string[] {
  if (!include) return [];
  return include
    .split(',')
    .map((path) => path.trim())
    .filter(Boolean);
}
