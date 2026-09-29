import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { declaredDocumentShape } from './document-shape.js';
import { jsonApiResource } from './resource.js';
import { toMany, toOne, type RelatedResource } from './relationship.js';

const subjects = jsonApiResource('subjects', z.object({ name: z.string(), gradeLevels: z.array(z.number()) }));

const classes = jsonApiResource('classes', z.object({ name: z.string(), orgId: z.string() }), {
  relationships: {
    subject: toOne(
      () => subjects,
      (row) => row['subject'],
    ),
  },
});

const sessions = jsonApiResource('sessions', z.object({ startsAt: z.string() }), {
  relationships: {
    class: toOne(
      () => classes,
      (row) => row['class'],
    ),
  },
});

describe('declaredDocumentShape', () => {
  it('answers each reachable type with its attributes and its relationships, which the standard calls its fields', () => {
    expect(declaredDocumentShape(classes).fields).toEqual({
      classes: ['name', 'orgId', 'subject'],
      subjects: ['name', 'gradeLevels'],
    });
  });

  it('answers a type two declarations reach with the fields of both', () => {
    // One relationship reaches the whole subject, the other only its identifier; the document can carry either.
    const subjectIdentifier = jsonApiResource('subjects', z.object({}));
    const lessons = jsonApiResource('lessons', z.object({ title: z.string() }), {
      relationships: {
        subject: toOne(
          () => subjects,
          (row) => row['subject'],
        ),
        replacedSubject: toOne(
          () => subjectIdentifier,
          (row) => row['replacedSubject'],
        ),
      },
    });
    expect(declaredDocumentShape(lessons).fields.subjects).toEqual(['name', 'gradeLevels']);
  });

  it('answers a nested relationship as the dotted path a document compounds it under', () => {
    expect(declaredDocumentShape(sessions).include).toEqual(['class', 'class.subject']);
  });

  it('answers no path at all for a resource declaring no relationship', () => {
    expect(declaredDocumentShape(subjects)).toEqual({ fields: { subjects: ['name', 'gradeLevels'] }, include: [] });
  });

  it('stops a path at maxIncludeDepth, and answers fieldsets only for the types a kept path reaches', () => {
    const shape = declaredDocumentShape(sessions, { maxIncludeDepth: 1 });
    expect(shape.include).toEqual(['class']);
    expect(Object.keys(shape.fields)).toEqual(['sessions', 'classes']);
  });

  it('walks three relationships deep by default', () => {
    const venues = jsonApiResource('venues', z.object({ name: z.string() }), {
      relationships: {
        session: toOne(
          () => sessions,
          (row) => row['session'],
        ),
      },
    });
    const cities = jsonApiResource('cities', z.object({ name: z.string() }), {
      relationships: {
        venue: toOne(
          () => venues,
          (row) => row['venue'],
        ),
      },
    });
    const regions = jsonApiResource('regions', z.object({ name: z.string() }), {
      relationships: {
        city: toOne(
          () => cities,
          (row) => row['city'],
        ),
      },
    });
    const countries = jsonApiResource('countries', z.object({ name: z.string() }), {
      relationships: {
        region: toOne(
          () => regions,
          (row) => row['region'],
        ),
      },
    });

    const { include } = declaredDocumentShape(countries);
    expect(include).toContain('region.city.venue');
    expect(include).not.toContain('region.city.venue.session');
  });

  it('walks a cycle once, so two resources naming each other terminate', () => {
    // One thunk of the pair carries a return type: without it each side's type is inferred from the other's (TS7022).
    const authors = jsonApiResource('authors', z.object({ name: z.string() }), {
      relationships: {
        books: toMany(
          (): RelatedResource => books,
          (row) => row['books'],
        ),
      },
    });
    const books = jsonApiResource('books', z.object({ title: z.string() }), {
      relationships: {
        author: toOne(
          () => authors,
          (row) => row['author'],
        ),
      },
    });

    expect(declaredDocumentShape(authors).include).toEqual(['books']);
  });
});
