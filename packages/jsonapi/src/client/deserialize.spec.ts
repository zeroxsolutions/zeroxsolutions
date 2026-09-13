import { deserializeDocument } from './deserialize.js';

describe('deserializeDocument', () => {
  it('flattens a single-resource document into a plain model', () => {
    const model = deserializeDocument<{ id: string; displayName: string; gradeLevel: number }>({
      data: { type: 'students', id: 'stu_1', attributes: { displayName: 'Tú', gradeLevel: 5 } },
    });

    expect(model.id).toBe('stu_1');
    expect(model.displayName).toBe('Tú');
    expect(model.gradeLevel).toBe(5);
  });

  it('flattens a collection document into an array of models', () => {
    const models = deserializeDocument<Array<{ id: string; displayName: string }>>({
      data: [
        { type: 'students', id: 'stu_1', attributes: { displayName: 'Tú' } },
        { type: 'students', id: 'stu_2', attributes: { displayName: 'An' } },
      ],
    });

    expect(models).toHaveLength(2);
    expect(models[1].displayName).toBe('An');
  });
});
