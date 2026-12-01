// db/db.js
const environment = process.env.NODE_ENV || "development";
const config = require("../knexfile")[environment];
if (!config) {
    throw new Error(`No Knex configuration found for NODE_ENV=${environment}`);
}
const knex = require("knex")(config);
module.exports = knex;
