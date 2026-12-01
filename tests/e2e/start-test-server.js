async function startTestServer() {
    process.env.NODE_ENV = "test";
    process.env.PORT = "3000";

    const knex = require("../../db/db");
    await knex.migrate.latest();
    const app = require("../../src/app");
    app.listen(process.env.PORT);
}

startTestServer().catch((error) => {
    console.error("Unable to start the Playwright test server", error);
    process.exit(1);
});
