/** A domain object with a stable identity — two entities are equal when their `id`s match, not their attributes. */
export abstract class Entity<TId> {
  protected constructor(readonly id: TId) {}

  equals(other?: Entity<TId>): boolean {
    return other instanceof Entity && other.id === this.id;
  }
}
