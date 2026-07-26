const { readFileSync } = require('fs');

// Reading the SWC compilation config for the spec files
const swcJestConfig = JSON.parse(readFileSync(`${__dirname}/.spec.swcrc`, 'utf-8'));

// Disable .swcrc look-up by SWC core because we're passing in swcJestConfig ourselves
swcJestConfig.swcrc = false;

module.exports = {
  displayName: '@zeroxsolutions/db',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]s$': ['@swc/jest', swcJestConfig],
  },
  // `uuid@14` ships ESM-only (`"type": "module"`); let Jest transform it (and its subpath imports)
  // so the test runtime can load specs that pull the outbox table's uuid v7 `$defaultFn`. Without
  // this, Jest parses `export ...` from `node_modules/uuid` as raw CJS and fails to load the spec.
  // The pattern must account for pnpm's nested layout (`node_modules/.pnpm/uuid@.../node_modules/uuid/...`).
  transformIgnorePatterns: ['/node_modules/(?!.*uuid)'],
  passWithNoTests: true,
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: 'test-output/jest/coverage',
};
