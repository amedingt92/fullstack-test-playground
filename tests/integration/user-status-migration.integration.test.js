const knexFactory = require('knex');
const knexConfig = require('../../knexfile').test;
const createUsersTable = require('../../db/migrations/202505241_create_users_table');
const addUserStatus = require('../../db/migrations/202612010001_add_user_status');

describe('User status migration', () => {
    let database;

    beforeAll(async () => {
        database = knexFactory(knexConfig);
        await createUsersTable.up(database);
        await database('users').insert({ name: 'Legacy User', email: 'legacy@example.com' });
        await addUserStatus.up(database);
    });

    afterAll(async () => {
        await database.destroy();
    });

    it('preserves existing records and assigns active status', async () => {
        const user = await database('users').where({ email: 'legacy@example.com' }).first();
        expect(user).toMatchObject({ name: 'Legacy User', email: 'legacy@example.com', status: 'active' });
    });

    it('enforces the allowed account status values in SQLite', async () => {
        await expect(database('users').insert({
            name: 'Invalid Status',
            email: 'invalid-status@example.com',
            status: 'pending',
        })).rejects.toThrow();
    });
});
