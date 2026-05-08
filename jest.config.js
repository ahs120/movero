module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js'],
  coverageDirectory: 'coverage',
  collectCoverageFrom: [
    'services/**/*.js',
    'controllers/**/*.js',
    'middleware/**/*.js',
    'utils/**/*.js',
  ],
  coverageThreshold: {
    global: { branches: 60, functions: 70, lines: 70 },
  },
  setupFilesAfterEnv: ['<rootDir>/__tests__/setup.js'],
};
