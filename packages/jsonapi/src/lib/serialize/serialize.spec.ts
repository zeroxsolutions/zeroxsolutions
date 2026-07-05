import { z } from 'zod';
import { resourceCollectionDocument, resourceDocument } from '../document/resource-document.js';
import { createSerializer } from './create-serializer.js';
import { serializeCollection } from './serialize-collection.js';
import { serializeResource } from './serialize-resource.js';

const studentAttributes = z.object({ displayName: z.string(), gradeLevel: z.number() });
const serializer = createSerializer('students', { projection: { displayName: 1, gradeLevel: 1 } });

describe('serialize ↔ document agreement', () => {
  it('serializeResource output validates against resourceDocument and drops non-projected fields', async () => {
    const doc = await serializeResource(serializer, {
      id: 'stu_1',
      displayName: 'Tú',
      gradeLevel: 5,
      orgId: 'o1',
    });

    expect(resourceDocument('students', studentAttributes).safeParse(doc).success).toBe(true);
    expect(doc.jsonapi).toEqual({ version: '1.1' });
    expect((doc.data as { attributes: unknown }).attributes).toEqual({ displayName: 'Tú', gradeLevel: 5 });
  });

  it('serializeCollection output validates and carries pagination links + meta', async () => {
    const doc = await serializeCollection(
      serializer,
      [{ id: 'stu_1', displayName: 'Tú', gradeLevel: 5 }],
      {
        links: { self: '/students', next: '/students?page[offset]=20&page[limit]=20', prev: null },
        meta: { total: 1 },
      },
    );

    expect(resourceCollectionDocument('students', studentAttributes).safeParse(doc).success).toBe(true);
    expect((doc.data as unknown[]).length).toBe(1);
    expect(doc.meta).toEqual({ total: 1 });
  });
});
