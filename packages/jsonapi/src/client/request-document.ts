/** One relationship as a client writes it: the related resource's identifier, `null` to clear a to-one, or a list. */
export type RelationshipInput =
  | { readonly type: string; readonly id: string }
  | null
  | readonly { readonly type: string; readonly id: string }[];

/**
 * The request document {@link toRequestDocument} returns: the `type`, then each member it was handed and no other, so
 * a route's declared body checks it member by member.
 */
export type ToRequestDocument<T extends string, Id, A, L> = {
  data: { type: T } & ([Id] extends [string] ? { id: Id } : unknown) &
    ([A] extends [never] ? unknown : { attributes: A }) &
    ([L] extends [never] ? unknown : { relationships: { [K in keyof L]: { data: L[K] } } });
};

/**
 * Builds the JSON:API request document a write sends: one resource object of `type`, its attributes, and each
 * relationship wrapped in the relationship object the standard requires, so no caller writes `{ data: ... }` by hand.
 *
 * The result is typed from the call alone, and never from the type it is assigned to, so a route's declared body can
 * refuse a document missing the `id` an update needs.
 *
 * @param init - `id` on an update and never on a create; the attributes the write changes; each relationship as the
 *   related resource's identifier, `null` to clear a to-one, or a list for a to-many
 */
export function toRequestDocument<
  const T extends string,
  Id extends string | undefined = undefined,
  A extends object = never,
  const L extends Readonly<Record<string, RelationshipInput>> = never,
>(
  type: T,
  init: { id?: Id; attributes?: A; relationships?: L },
): ToRequestDocument<T, NoInfer<Id>, NoInfer<A>, NoInfer<L>> {
  const { id, attributes, relationships } = init;
  const linkage =
    relationships === undefined
      ? undefined
      : Object.fromEntries(Object.entries(relationships).map(([name, data]) => [name, { data }] as const));
  // The members are the ones handed, which is what the conditional type above spells.
  return {
    data: {
      type,
      ...(id === undefined ? {} : { id }),
      ...(attributes === undefined ? {} : { attributes }),
      ...(linkage === undefined ? {} : { relationships: linkage }),
    },
  } as ToRequestDocument<T, NoInfer<Id>, NoInfer<A>, NoInfer<L>>;
}
