import { z } from 'zod';
import { jsonApiResource } from './resource-object.js';
import { resourceCollectionDocument, resourceDocument } from './resource-document.js';

const studentAttributes = z.object({ displayName: z.string(), gradeLevel: z.number() });

describe('resourceDocument', () => {
  const StudentDoc = resourceDocument('students', studentAttributes);

  it('validates a single JSON:API resource document', () => {
    const result = StudentDoc.safeParse({
      data: { type: 'students', id: 'stu_1', attributes: { displayName: 'Tú', gradeLevel: 5 } },
    });
    expect(result.success).toBe(true);
  });

  it('rejects the wrong resource type or a missing id', () => {
    const wrongType = StudentDoc.safeParse({
      data: { type: 'teachers', id: 'x', attributes: { displayName: 'a', gradeLevel: 1 } },
    });
    const noId = StudentDoc.safeParse({
      data: { type: 'students', attributes: { displayName: 'a', gradeLevel: 1 } },
    });
    expect(wrongType.success).toBe(false);
    expect(noId.success).toBe(false);
  });

  it('rejects attributes that violate the derived schema', () => {
    const badAttr = StudentDoc.safeParse({
      data: { type: 'students', id: 'stu_1', attributes: { displayName: 'a', gradeLevel: 'five' } },
    });
    expect(badAttr.success).toBe(false);
  });
});

describe('resourceCollectionDocument', () => {
  const StudentsDoc = resourceCollectionDocument('students', studentAttributes);

  it('validates a collection with pagination links and meta', () => {
    const result = StudentsDoc.safeParse({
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
    const single = StudentsDoc.safeParse({
      data: { type: 'students', id: 'x', attributes: { displayName: 'a', gradeLevel: 1 } },
    });
    expect(single.success).toBe(false);
  });
});

describe('resourceDocument — typed `included` (compound document)', () => {
  const membershipResource = jsonApiResource(
    'memberships',
    z.object({ role: z.string(), orgId: z.string() }),
  );
  const UserDoc = resourceDocument('users', z.object({ email: z.string() }), {
    included: membershipResource,
  });

  it('validates a compound document whose included members match the typed schema', () => {
    const result = UserDoc.safeParse({
      data: { type: 'users', id: 'usr_1', attributes: { email: 'a@b.c' } },
      included: [{ type: 'memberships', id: 'mem_1', attributes: { role: 'teacher', orgId: 'org_1' } }],
    });
    expect(result.success).toBe(true);
  });

  it('rejects an included member whose attributes violate the typed schema', () => {
    const missingOrgId = UserDoc.safeParse({
      data: { type: 'users', id: 'usr_1', attributes: { email: 'a@b.c' } },
      included: [{ type: 'memberships', id: 'mem_1', attributes: { role: 'teacher' } }],
    });
    expect(missingOrgId.success).toBe(false);
  });

  it('stays permissive about included members when no schema is passed (back-compat)', () => {
    const Doc = resourceDocument('users', z.object({ email: z.string() }));
    const result = Doc.safeParse({
      data: { type: 'users', id: 'usr_1', attributes: { email: 'a@b.c' } },
      included: [{ type: 'anything', id: 'x', attributes: { whatever: 123 } }],
    });
    expect(result.success).toBe(true);
  });
});
