const base = require('./jest.config.js');
module.exports = async () => ({
  ...(await (typeof base === 'function' ? base() : base)),
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
  testMatch: ['<rootDir>/app/dashboard/reorderConflict.test.tsx'],
});
