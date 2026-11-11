import { describe, expect, it } from 'vitest';
import { DISTANCE_UNITS } from './conversion.js';
import { heldUnit } from './held-unit.js';

describe('heldUnit', () => {
  it('opens on the unit the reader stored', () => {
    expect(heldUnit('mile', DISTANCE_UNITS)).toBe('mile');
  });

  it('opens on the first unit where the reader stored none, or one no longer offered', () => {
    expect(heldUnit(undefined, DISTANCE_UNITS)).toBe('kilometer');
    expect(heldUnit('furlong', DISTANCE_UNITS)).toBe('kilometer');
  });

  it('throws on an empty list, which leaves nothing to open on', () => {
    expect(() => heldUnit('mile', [])).toThrow(TypeError);
  });
});
