const nxPreset = require('@nx/jest/preset').default;

module.exports = {
  ...nxPreset,
  // `nodenext` requires the `.js` extension on relative imports in source; strip it so Jest
  // resolves the on-disk `.ts`/`.js`. Workspace-wide so every package's tests inherit it.
  moduleNameMapper: {
    ...(nxPreset.moduleNameMapper ?? {}),
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
};
