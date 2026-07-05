import { z } from 'zod';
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
