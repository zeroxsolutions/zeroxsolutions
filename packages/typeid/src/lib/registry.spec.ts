import { createTypeIdRegistry } from './registry.js';
import { TypeIdPrefixMismatch } from './errors.js';

const UUID = '01890a5d-ac96-774b-bcce-b302099a8057';
const registry = createTypeIdRegistry({ users: 'user', workspaces: 'wksp' });

describe('createTypeIdRegistry', () => {
  it('encodes by resource type using the mapped prefix', () => {
    expect(registry.encode('users', UUID).startsWith('user_')).toBe(true);
    expect(registry.encode('workspaces', UUID).startsWith('wksp_')).toBe(true);
  });

  it('exposes the prefix for a type', () => {
    expect(registry.prefixOf('workspaces')).toBe('wksp');
  });

  it('round-trips through the mapped prefix', () => {
    expect(registry.decode('users', registry.encode('users', UUID))).toBe(UUID);
  });

  it('rejects a workspace id decoded under the users type', () => {
    const workspaceId = registry.encode('workspaces', UUID);
    expect(() => registry.decode('users', workspaceId)).toThrow(TypeIdPrefixMismatch);
    expect(registry.tryDecode('users', workspaceId).ok).toBe(false);
  });
});
