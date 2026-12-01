const path = require("path");

const environment = process.env.NODE_ENV || "development";
const configuredDatabasePath = process.env.DATABASE_PATH;
const developmentDatabasePath = configuredDatabasePath
    ? path.resolve(__dirname, configuredDatabasePath)
    : path.join(__dirname, "dev.sqlite3");

if (environment === "production") {
    if (!configuredDatabasePath) {
        throw new Error("DATABASE_PATH must point to a persistent SQLite file in production.");
    }
    if (!path.isAbsolute(configuredDatabasePath)) {
        throw new Error("DATABASE_PATH must be an absolute path in production.");
    }
}

module.exports = {
    development: {
        client: "sqlite3",
        connection: {
            filename: developmentDatabasePath,
        },
        useNullAsDefault: true,
        migrations: {
            directory: "./db/migrations",
        },
        seeds: {
            directory: "./db/seeds",
        },
    },
    test: {
        client: "sqlite3",
        connection: {
            filename: ":memory:",
        },
        useNullAsDefault: true,
        migrations: {
            directory: "./db/migrations",
        },
        seeds: {
            directory: "./db/seeds",
        },
    },
    production: {
        client: "sqlite3",
        connection: {
            filename: configuredDatabasePath,
        },
        useNullAsDefault: true,
        migrations: {
            directory: path.join(__dirname, "db/migrations"),
        },
        seeds: {
            directory: path.join(__dirname, "db/seeds"),
        },
    },
};
