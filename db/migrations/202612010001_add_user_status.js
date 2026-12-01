exports.up = function (knex) {
    // SQLite applies the default to every pre-existing row as the column is added.
    return knex.schema.raw(
        "ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive'))"
    );
};

exports.down = function (knex) {
    return knex.schema.alterTable("users", (table) => {
        table.dropColumn("status");
    });
};
