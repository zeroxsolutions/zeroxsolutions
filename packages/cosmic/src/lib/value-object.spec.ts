import { ValueObject } from './value-object.js';

class Money extends ValueObject {
  constructor(
    readonly amount: number,
    readonly currency: string,
  ) {
    super();
  }
  protected equalityComponents(): readonly unknown[] {
    return [this.amount, this.currency];
  }
}

class Weight extends ValueObject {
  constructor(readonly grams: number) {
    super();
  }
  protected equalityComponents(): readonly unknown[] {
    return [this.grams];
  }
}

describe('ValueObject', () => {
  it('is equal when every component matches', () => {
    expect(new Money(10, 'USD').equals(new Money(10, 'USD'))).toBe(true);
  });

  it('differs when any component differs', () => {
    expect(new Money(10, 'USD').equals(new Money(10, 'VND'))).toBe(false);
  });

  it('differs across value-object classes with the same shape', () => {
    expect(new Money(10, 'USD').equals(new Weight(10) as unknown as Money)).toBe(false);
  });

  it('is not equal to undefined', () => {
    expect(new Money(10, 'USD').equals(undefined)).toBe(false);
  });
});
