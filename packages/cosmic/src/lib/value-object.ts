/**
 * An immutable, identity-less domain value (`Money`, `Capacity`). Two value objects of the same class are
 * equal when their equality components are equal — subclasses declare those components.
 */
export abstract class ValueObject {
  protected abstract equalityComponents(): readonly unknown[];

  equals(other?: ValueObject): boolean {
    if (!other || other.constructor !== this.constructor) return false;
    const own = this.equalityComponents();
    const theirs = other.equalityComponents();
    return own.length === theirs.length && own.every((value, i) => Object.is(value, theirs[i]));
  }
}
