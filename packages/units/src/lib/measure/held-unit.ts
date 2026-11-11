/**
 * The unit a reading opens on: `stored` where it is still one of `units`, else the first of `units`. A
 * reading has to open on something, and a reader who stored nothing is the common case.
 *
 * `stored` is `unknown` because it comes off a store or a wire that may hold a unit `units` has since
 * dropped.
 *
 * @throws TypeError on an empty `units`, which leaves nothing to open on
 */
export function heldUnit<U extends string>(stored: unknown, units: readonly U[]): U {
  return units.reduce((kept, unit) => (unit === stored ? unit : kept));
}
