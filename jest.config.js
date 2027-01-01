/* eslint-disable @typescript-eslint/no-require-imports */
const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
})

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testEnvironment: 'jest-environment-jsdom',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
  // Jest runs the UI component suites (jsdom). Node-runner suites under lib/
  // and app/api (*.test.ts, node:test style) belong to `npm test` — scoping
  // testMatch to the UI trees stops Jest from claiming node-style .tsx files
  // there (e.g. lib/generateResumePDF.test.tsx tried to import the ESM-only
  // @react-pdf/renderer and registered zero Jest tests).
  testMatch: [
    "<rootDir>/__tests__/**/*.test.[jt]s?(x)",
    "<rootDir>/app/**/*.test.[jt]sx",
    "<rootDir>/components/**/*.test.[jt]sx",
  ],
}

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
module.exports = createJestConfig(customJestConfig)
