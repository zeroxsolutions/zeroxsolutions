import { describe, expect, it } from 'vitest';
import {
  applyFields,
  documentResources,
  mergeIncluded,
  type JsonApiDocument,
} from './compose.js';

describe('applyFields', () => {
  const doc: JsonApiDocument = {
    data: [
      {
        type: 'classes',
        id: 'c1',
        attributes: { name: 'Algebra', gradeLevel: 8, subjectId: 's1' },
      },
      {
        type: 'classes',
        id: 'c2',
        attributes: { name: 'Geometry', gradeLevel: 9, subjectId: 's2' },
      },
    ],
    included: [
      {
        type: 'subjects',
        id: 's1',
        attributes: { name: 'Math', gradeLevels: [8, 9] },
      },
    ],
  };

  const attributesOf = (out: JsonApiDocument, index: number): unknown =>
    (out.data as { attributes: unknown }[])[index]?.attributes;

  it('narrows a targeted type to only the requested attributes', () => {
    const out = applyFields(doc, { classes: ['name'] });
    expect(attributesOf(out, 0)).toEqual({ name: 'Algebra' });
    expect(attributesOf(out, 1)).toEqual({ name: 'Geometry' });
  });

  it('leaves a type with no requested fieldset untouched', () => {
    const out = applyFields(doc, { classes: ['name'] });
    expect(out.included?.[0]?.attributes).toEqual({
      name: 'Math',
      gradeLevels: [8, 9],
    });
  });

  it('returns the document unchanged when no fieldsets are requested', () => {
    expect(applyFields(doc, {})).toBe(doc);
  });

  it('narrows both data and included when both types are targeted', () => {
    const out = applyFields(doc, { classes: ['gradeLevel'], subjects: ['name'] });
    expect(attributesOf(out, 0)).toEqual({ gradeLevel: 8 });
    expect(out.included?.[0]?.attributes).toEqual({ name: 'Math' });
  });

  it('narrows relationships by the same set, since both are fields', () => {
    // The standard: "a resource object's attributes and its relationships are collectively called its
    // fields". A fieldset that narrowed only attributes would answer with linkage the caller excluded.
    const withRelationships: JsonApiDocument = {
      data: {
        type: 'classes',
        id: 'c1',
        attributes: { name: 'Algebra' },
        relationships: {
          subject: { data: { type: 'subjects', id: 's1' } },
          teachers: { data: [{ type: 'users', id: 'u1' }] },
        },
      },
    };

    const out = applyFields(withRelationships, { classes: ['name', 'subject'] });

    expect((out.data as { relationships: unknown }).relationships).toEqual({
      subject: { data: { type: 'subjects', id: 's1' } },
    });
  });
});

describe('mergeIncluded', () => {
  const base: JsonApiDocument = {
    data: { type: 'classes', id: 'c1', attributes: { name: 'Algebra' } },
  };

  it('adds related resources to included', () => {
    const out = mergeIncluded(base, [
      { type: 'subjects', id: 's1', attributes: { name: 'Math' } },
    ]);
    expect(out.included).toEqual([
      { type: 'subjects', id: 's1', attributes: { name: 'Math' } },
    ]);
  });

  it('de-duplicates by type + id', () => {
    const dup = { type: 'subjects', id: 's1', attributes: { name: 'Math' } };
    const out = mergeIncluded(base, [dup, { ...dup }]);
    expect(out.included).toHaveLength(1);
  });

  it('never echoes a primary data resource into included', () => {
    const out = mergeIncluded(base, [
      { type: 'classes', id: 'c1', attributes: { name: 'Algebra' } },
    ]);
    expect(out.included).toBeUndefined();
  });

  it('returns the document unchanged when there is nothing to merge', () => {
    expect(mergeIncluded(base, [])).toBe(base);
  });
});

describe('documentResources', () => {
  it('reads a single document, a collection, and an empty one alike', () => {
    const single: JsonApiDocument = { data: { type: 'classes', id: 'c1' } };
    const collection: JsonApiDocument = {
      data: [{ type: 'classes', id: 'c1' }],
      included: [{ type: 'subjects', id: 's1' }],
    };

    expect(documentResources(single)).toEqual([{ type: 'classes', id: 'c1' }]);
    expect(documentResources(collection)).toHaveLength(2);
    // `data: null` is a legal single document - an empty to-one relationship's related resource.
    expect(documentResources({ data: null })).toEqual([]);
  });
});
