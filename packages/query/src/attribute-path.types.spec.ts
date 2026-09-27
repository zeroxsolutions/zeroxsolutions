import type { AttributePath, AttributeValue } from './attribute-path.js';

interface Place {
  name: string;
  activities: ('beach' | 'diving')[];
  openState: { status: 'open' } | { status: 'closed'; opensAt: string | null };
  costs: { entry?: { amount: number; currency: string } };
}

const paths: AttributePath<Place>[] = ['name', 'activities', 'openState.status', 'costs.entry.amount'];
// @ts-expect-error - no such member
const typo: AttributePath<Place> = 'openState.statu';
// @ts-expect-error - four segments is past the default depth of 3
const deep: AttributePath<{ a: { b: { c: { d: number } } } }> = 'a.b.c.d';

const status: AttributeValue<Place, 'openState.status'> = 'closed';
const activity: AttributeValue<Place, 'activities'> = 'beach';
const amount: AttributeValue<Place, 'costs.entry.amount'> = 100000;

describe('AttributePath', () => {
  it('costs nothing at runtime', () => {
    void [paths, typo, deep, status, activity, amount];
    expect(true).toBe(true);
  });
});
