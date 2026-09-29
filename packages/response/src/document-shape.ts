import type { GraphRoot, TypedDocumentShape } from './document-graph.js';
import type { RelatedResource } from './relationship.js';

/**
 * What a client may ask a document to be shaped as, read off the declaration itself - the permit list a query guard
 * needs, without a second copy of it.
 *
 * The attribute keys ARE the projection, so a list written by hand beside them permits a column the resource stopped
 * publishing, or refuses one it started, with both halves compiling and both suites green.
 *
 * `maxIncludeDepth` bounds a path in relationships, 3 by default: the depth a route's own relation load reaches. A
 * fieldset is answered only for a type some kept path reaches, the root included.
 *
 * The answer's type is bounded by `maxIncludeDepth` only where it is a literal; a `number` variable leaves the type
 * at its default depth of 3. Below an edge whose thunk is annotated as the wide `RelatedResource`, the walk still
 * descends while the type stops at that edge, so the value can permit paths and types the type does not offer.
 */
export function declaredDocumentShape<R extends GraphRoot, const D extends number = 3>(
  root: R,
  options: { maxIncludeDepth?: D } = {},
): TypedDocumentShape<R, D> {
  const maxDepth = options.maxIncludeDepth ?? 3;
  // A type two declarations reach (a whole resource under one relationship, its identifier alone under another) is
  // one type to a fieldset, so it permits the fields of every declaration that reaches it.
  const fields = new Map<string, Set<string>>();
  const reach = (resource: RelatedResource<never>): void => {
    const names = fields.get(resource.type) ?? new Set<string>();
    for (const name of [...Object.keys(resource.attributes.shape), ...Object.keys(resource.relationships)])
      names.add(name);
    fields.set(resource.type, names);
  };
  reach(root);
  const include: string[] = [];
  // A path never revisits a type: two resources naming each other make `class.subject.class...` infinite, and the
  // second lap addresses the same rows the first one already compounded.
  const walk = (resource: RelatedResource<never>, prefix: string, seen: ReadonlySet<string>, depth: number): void => {
    if (depth >= maxDepth) return;
    for (const [name, def] of Object.entries(resource.relationships)) {
      const related = def.related();
      if (seen.has(related.type)) continue;
      const path = prefix === '' ? name : `${prefix}.${name}`;
      include.push(path);
      reach(related);
      walk(related, path, new Set([...seen, related.type]), depth + 1);
    }
  };
  walk(root, '', new Set([root.type]), 0);
  return {
    fields: Object.fromEntries([...fields].map(([type, names]) => [type, [...names]])),
    include,
  } as TypedDocumentShape<R, D>;
}
