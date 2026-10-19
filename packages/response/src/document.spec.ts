import { z } from 'zod';
import { toMany, toOne } from './relationship.js';
import { jsonApiResource, type JsonApiResource } from './resource.js';

const students = jsonApiResource('students', z.object({ displayName: z.string(), gradeLevel: z.number() }));

describe('the single-resource document', () => {
  it('validates one resource of the declared type', () => {
    const result = students.document.safeParse({
      data: { type: 'students', id: 'stu_1', attributes: { displayName: 'Tú', gradeLevel: 5 } },
    });
    expect(result.success).toBe(true);
  });

  it('rejects the wrong resource type, a missing id, and attributes off the schema', () => {
    const wrongType = students.document.safeParse({
      data: { type: 'teachers', id: 'x', attributes: { displayName: 'a', gradeLevel: 1 } },
    });
    const noId = students.document.safeParse({
      data: { type: 'students', attributes: { displayName: 'a', gradeLevel: 1 } },
    });
    const badAttribute = students.document.safeParse({
      data: { type: 'students', id: 'stu_1', attributes: { displayName: 'a', gradeLevel: 'five' } },
    });
    expect([wrongType.success, noId.success, badAttribute.success]).toEqual([false, false, false]);
  });
});

describe('the collection document', () => {
  it('validates an array with pagination links and meta', () => {
    const result = students.collectionDocument.safeParse({
      data: [{ type: 'students', id: 'stu_1', attributes: { displayName: 'Tú', gradeLevel: 5 } }],
      links: {
        self: '/orgs/o1/students?page[offset]=0&page[limit]=20',
        next: '/orgs/o1/students?page[offset]=20&page[limit]=20',
        prev: null,
      },
      meta: { total: 42 },
    });
    expect(result.success).toBe(true);
  });

  it('requires data to be an array', () => {
    const single = students.collectionDocument.safeParse({
      data: { type: 'students', id: 'x', attributes: { displayName: 'a', gradeLevel: 1 } },
    });
    expect(single.success).toBe(false);
  });
});

describe('a declared relationship types the document', () => {
  const orgs = jsonApiResource('orgs', z.object({ name: z.string() }));
  const members = jsonApiResource('members', z.object({ role: z.string() }), {
    relationships: {
      org: toOne(
        () => orgs,
        (row) => row.org,
      ),
    },
  });

  it('pins the linkage to the related type', () => {
    const wrongLinkage = members.document.safeParse({
      data: {
        type: 'members',
        id: 'mem_1',
        attributes: { role: 'teacher' },
        relationships: { org: { data: { type: 'students', id: 'stu_1' } } },
      },
    });
    expect(wrongLinkage.success).toBe(false);
  });

  it('validates an included member against the related type schema', () => {
    const document = {
      data: { type: 'members', id: 'mem_1', attributes: { role: 'teacher' } },
      included: [{ type: 'orgs', id: 'org_1', attributes: { name: 'Acme' } }],
    };
    const badInclude = {
      ...document,
      included: [{ type: 'orgs', id: 'org_1', attributes: { name: 42 } }],
    };
    expect(members.document.safeParse(document).success).toBe(true);
    expect(members.document.safeParse(badInclude).success).toBe(false);
  });

  it('rejects an included member of a type nothing reaches', () => {
    const unreachable = members.document.safeParse({
      data: { type: 'members', id: 'mem_1', attributes: { role: 'teacher' } },
      included: [{ type: 'invoices', id: 'inv_1', attributes: { total: 10 } }],
    });
    expect(unreachable.success).toBe(false);
  });
});

describe('two resources naming each other', () => {
  // The thunk is what makes this declarable at all: `classes` names `subjects` before it is defined. One
  // side of the pair carries an explicit type, because tsc infers neither from the other (TS7022).
  const classAttributes = z.object({ name: z.string() });
  const classes: JsonApiResource<typeof classAttributes> = jsonApiResource('classes', classAttributes, {
    relationships: {
      subject: toOne(
        () => subjects,
        (row) => row.subject,
      ),
    },
  });
  const subjects = jsonApiResource('subjects', z.object({ title: z.string() }), {
    relationships: {
      classes: toMany(
        () => classes,
        (row) => row.classes,
      ),
    },
  });

  it('walks the cycle once and admits either type under included', () => {
    const result = classes.document.safeParse({
      data: { type: 'classes', id: 'c1', attributes: { name: 'Algebra' } },
      included: [
        { type: 'subjects', id: 's1', attributes: { title: 'Math' } },
        { type: 'classes', id: 'c2', attributes: { name: 'Geometry' } },
      ],
    });
    expect(result.success).toBe(true);
  });
});

describe('the document schemas read the standard as written', () => {
  const one = { type: 'students', id: 's1', attributes: { displayName: 'A', gradeLevel: 1 } };
  const orgs = jsonApiResource('orgs', z.object({ name: z.string() }));
  const withRelationship = jsonApiResource('members', z.object({ name: z.string() }), {
    relationships: {
      org: toOne(
        () => orgs,
        (row) => row.org,
      ),
    },
  });
  const memberRow = { type: 'members', id: 'm1', attributes: { name: 'A' } };

  it('refuses a data document that also carries errors', () => {
    expect(students.document.safeParse({ data: one, errors: [{ code: 'x' }] }).success).toBe(false);
  });

  it('reads a resource object with no attributes member', () => {
    expect(students.document.safeParse({ data: { type: 'students', id: 's1' } }).success).toBe(true);
  });

  it('reads jsonapi.ext and jsonapi.profile', () => {
    const jsonapi = { version: '1.1', ext: ['https://example.com/e'], profile: ['https://example.com/p'] };
    expect(students.document.parse({ data: one, jsonapi }).jsonapi).toEqual(jsonapi);
  });

  it('reads a top-level describedby link', () => {
    const links = { self: '/s/s1', describedby: '/openapi.json' };
    expect(students.document.parse({ data: one, links }).links).toEqual(links);
  });

  it('reads pagination links on a relationship', () => {
    const relationship = { links: { related: '/s/s1/org', next: '/s/s1/org?page[offset]=20' } };
    expect(
      withRelationship.resourceObject.safeParse({ ...memberRow, relationships: { org: relationship } }).success,
    ).toBe(true);
  });

  it('refuses a relationship object that carries none of links, data and meta', () => {
    expect(withRelationship.resourceObject.safeParse({ ...memberRow, relationships: { org: {} } }).success).toBe(false);
  });
});
