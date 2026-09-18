import { reachableResources, type RelatedResource } from './relationship.js';

/** The fieldsets and relationship paths one resource declaration can answer. */
export interface DeclaredDocumentShape {
  /** Every reachable type with the fields it publishes: its attribute names, then its relationship names. */
  fields: Record<string, string[]>;
  /** Every relationship path from the root, dotted for a nested one. */
  include: string[];
}

/**
 * What a client may ask a document to be shaped as, read off the declaration itself - the permit-list a query guard
 * needs, without a second copy of it.
 *
 * The attribute keys ARE the projection, so a list written by hand beside them permits a column the resource stopped
 * publishing, or refuses one it started, with both halves compiling and both suites green.
 */
export function declaredDocumentShape<C>(root: RelatedResource<C>): DeclaredDocumentShape {
  const fields = Object.fromEntries(
    reachableResources(root).map((resource) => [
      resource.type,
      [...Object.keys(resource.attributes.shape), ...Object.keys(resource.relationships)],
    ]),
  );

  const include: string[] = [];
  // A path never revisits a type: two resources naming each other make `class.subject.class...` infinite, and the
  // second lap addresses the same rows the first one already compounded.
  const walk = (resource: RelatedResource<C>, prefix: string, seen: ReadonlySet<string>): void => {
    for (const [name, def] of Object.entries(resource.relationships)) {
      const related = def.related();
      if (seen.has(related.type)) continue;
      const path = prefix === '' ? name : `${prefix}.${name}`;
      include.push(path);
      walk(related, path, new Set([...seen, related.type]));
    }
  };
  walk(root, '', new Set([root.type]));

  return { fields, include };
}
