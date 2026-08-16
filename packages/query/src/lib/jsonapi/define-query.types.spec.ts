import { defineCollectionQuery } from './define-query.js';
import type { CollectionQuerySpec } from '../../index.js';

/**
 * The permit-list's two compile-time checks, which no runtime assertion can make: they are what
 * `Field` and `Op` are type parameters for. A regression here does not fail an expectation - it turns
 * a `@ts-expect-error` into an "unused directive", so this file only earns its place in a project
 * whose `typecheck` target covers spec files.
 */

/** Stand-in for a row type - drop `name` from it and every list below that names it goes red. */
interface ClassRow {
  id: string;
  name: string;
  gradeLevel: number;
}

/** Stand-in for the executor's operator vocabulary (the house DB toolkit's `FilterOperator`). */
type Op = 'equals' | 'contains' | 'gt';

type ClassQuerySpec = CollectionQuerySpec<never, keyof ClassRow & string, Op>;

const permitted: ClassQuerySpec = {
  sortable: ['name', 'gradeLevel'],
  filterable: { name: { operators: ['equals', 'contains'] } },
};

const unlistedField: ClassQuerySpec = {
  // @ts-expect-error - `nickname` is not a column of ClassRow
  sortable: ['nickname'],
};

const unknownOperator: ClassQuerySpec = {
  filterable: {
    // @ts-expect-error - `simliar` is not one of the executor's operators
    name: { operators: ['simliar'] },
  },
};

describe('CollectionQuerySpec bound to a row and an operator vocabulary', () => {
  it('still builds a parser, so the checks cost nothing at runtime', () => {
    void unlistedField;
    void unknownOperator;
    expect(defineCollectionQuery(permitted).parse({ sort: 'name' }).sort).toEqual([{ field: 'name', direction: 'asc' }]);
  });
});
