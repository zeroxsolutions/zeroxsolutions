import { collectionQueryParser } from './query-parser.js';
import type { CollectionQueryPermits } from '../../index.js';

/**
 * The permit-list's two compile-time checks, which no runtime assertion can make. A regression here does not fail an
 * expectation - it turns a `@ts-expect-error` into an "unused directive", so this file only counts in a project whose
 * `typecheck` target covers spec files.
 */

/** Stand-in for a row type - drop `name` from it and every list below that names it goes red. */
interface ClassRow {
  id: string;
  name: string;
  gradeLevel: number;
}

/** Stand-in for the executor's operator vocabulary (the house DB toolkit's `FilterOperator`). */
type Op = 'equals' | 'contains' | 'gt';

type ClassQueryPermits = CollectionQueryPermits<never, keyof ClassRow & string, Op>;

const permitted: ClassQueryPermits = {
  sortable: ['name', 'gradeLevel'],
  filterable: { name: { operators: ['equals', 'contains'] } },
};

const unlistedField: ClassQueryPermits = {
  // @ts-expect-error - `nickname` is not a column of ClassRow
  sortable: ['nickname'],
};

const unknownOperator: ClassQueryPermits = {
  filterable: {
    // @ts-expect-error - `simliar` is not one of the executor's operators
    name: { operators: ['simliar'] },
  },
};

describe('CollectionQueryPermits bound to a row and an operator vocabulary', () => {
  it('still builds a parser, so the checks cost nothing at runtime', () => {
    void unlistedField;
    void unknownOperator;
    expect(collectionQueryParser(permitted).parse({ sort: 'name' }).sort).toEqual([
      { field: 'name', direction: 'asc' },
    ]);
  });
});
