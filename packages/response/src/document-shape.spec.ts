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

  it('answers a nested relationship as the dotted path a document compounds it under', () => {
    expect(declaredDocumentShape(sessions).include).toEqual(['class', 'class.subject']);
  });

  it('answers no path at all for a resource declaring no relationship', () => {
    expect(declaredDocumentShape(subjects)).toEqual({ fields: { subjects: ['name', 'gradeLevels'] }, include: [] });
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
