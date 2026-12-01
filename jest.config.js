module.exports = {
    // Run before test modules are loaded so db/db.js selects the in-memory DB.
    setupFiles: ["<rootDir>/tests/setupTestEnv.js"],
    testPathIgnorePatterns: [
        '/node_modules/',
        '/tests/e2e/' // Add this line to ignore Playwright tests
    ],
    testEnvironment: "node",
    verbose: true,
};
