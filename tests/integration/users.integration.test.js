const request = require('supertest');
const app = require('../../src/app');
const knex = require('../../db/db');  // shared Knex instance


beforeAll(async () => {
    await knex.migrate.latest();
});

afterAll(async () => {
    await knex.destroy();
});

describe('Users API Integration Tests', () => {
    beforeEach(async () => {
        await knex('users').truncate(); // Clear table before each test
    });

    it('GET /api/users - should return a list of users', async () => {
        await knex('users').insert({ name: 'Sample', email: 'sample@example.com' });
        const response = await request(app).get('/api/users');
        expect(response.status).toBe(200);
        expect(response.body.users).toHaveLength(1);
        expect(response.body.pagination).toEqual({ currentPage: 1, pageSize: 10, total: 1, totalPages: 1 });
        expect(response.body.users[0].status).toBe('active');
    });

    it('POST /api/users - should create a new user with valid data', async () => {
        const newUser = { name: 'Unique User', email: 'uniqueuser@example.com' };
        const response = await request(app).post('/api/users').send(newUser);
        expect(response.status).toBe(201);
        expect(response.body).toHaveProperty('id');
        expect(response.body.name).toBe(newUser.name);
        expect(response.body.email).toBe(newUser.email);
    });

    it('POST /api/users - should fail with missing name or email', async () => {
        const response = await request(app).post('/api/users').send({ email: 'no_name@example.com' });
        expect(response.status).toBe(400);
        expect(response.body.error).toMatch(/Name and email are required/);
    });

    it('GET /api/users/:id - should return a specific user', async () => {
        const [id] = await knex('users').insert({ name: 'FindMe', email: 'findme@example.com' });
        const response = await request(app).get(`/api/users/${id}`);
        expect(response.status).toBe(200);
        expect(response.body.id).toBe(id);
    });

    it('PUT /api/users/:id - should update a user with valid data', async () => {
        const [id] = await knex('users').insert({ name: 'Old', email: 'old@example.com' });
        const updatedData = { name: 'New', email: 'new@example.com' };
        const response = await request(app).put(`/api/users/${id}`).send(updatedData);
        expect(response.status).toBe(200);
        expect(response.body.name).toBe(updatedData.name);
        expect(response.body.email).toBe(updatedData.email);
    });

    it('DELETE /api/users/:id - should delete a user', async () => {
        const [id] = await knex('users').insert({ name: 'ToDelete', email: 'todelete@example.com' });
        const response = await request(app).delete(`/api/users/${id}`);
        expect(response.status).toBe(200);
        expect(response.body.message).toMatch(/User deleted/);
    });

    it('GET /api/users supports case-insensitive name and email search', async () => {
        await knex('users').insert([
            { name: 'Alice Jones', email: 'alice@example.com' },
            { name: 'Bob Smith', email: 'bob@sample.org' },
        ]);

        const byName = await request(app).get('/api/users?search=ALICE');
        const byEmail = await request(app).get('/api/users?search=SAMPLE.ORG');

        expect(byName.body.users.map((user) => user.name)).toEqual(['Alice Jones']);
        expect(byEmail.body.users.map((user) => user.name)).toEqual(['Bob Smith']);
    });

    it("search treats percent and underscore as literal email characters", async () => {
        await knex("users").insert([
            { name: "Percent Match", email: "literal%mark@example.com" },
            { name: "Percent Other", email: "literalXmark@example.com" },
            { name: "Underscore Match", email: "literal_mark@example.com" },
            { name: "Underscore Other", email: "literalXmark2@example.com" },
        ]);

        const percent = await request(app).get("/api/users?search=literal%25mark%40example.com");
        const underscore = await request(app).get("/api/users?search=literal_mark%40example.com");

        expect(percent.body.users.map((user) => user.name)).toEqual(["Percent Match"]);
        expect(underscore.body.users.map((user) => user.name)).toEqual(["Underscore Match"]);
    });

    it('GET /api/users combines search, status, and pagination filters', async () => {
        await knex('users').insert([
            { name: 'Alex One', email: 'one@example.com', status: 'active' },
            { name: 'Alex Two', email: 'two@example.com', status: 'inactive' },
            { name: 'Alex Three', email: 'three@example.com', status: 'inactive' },
        ]);

        const response = await request(app).get('/api/users?search=alex&status=inactive&page=2&limit=1');
        expect(response.status).toBe(200);
        expect(response.body.users.map((user) => user.name)).toEqual(['Alex Three']);
        expect(response.body.pagination).toEqual({ currentPage: 2, pageSize: 1, total: 2, totalPages: 2 });
    });

    it('returns an empty page and zero total pages when no users match', async () => {
        const response = await request(app).get('/api/users?search=missing');
        expect(response.status).toBe(200);
        expect(response.body.users).toEqual([]);
        expect(response.body.pagination).toEqual({ currentPage: 1, pageSize: 10, total: 0, totalPages: 0 });
    });

    it.each([
        ['?page=0', 'Invalid query parameters'],
        ['?page=1.5', 'Invalid query parameters'],
        ["?page=1000001", "Invalid query parameters"],
        ["?page=9007199254740992", "Invalid query parameters"],
        ['?limit=101', 'Invalid query parameters'],
        ['?status=pending', 'Invalid query parameters'],
    ])('rejects invalid user list query %s', async (query, message) => {
        const response = await request(app).get(`/api/users${query}`);
        expect(response.status).toBe(400);
        expect(response.body.error).toBe(message);
        expect(response.body.code).toBe('VALIDATION_ERROR');
    });

    it('rejects invalid user input and normalizes whitespace', async () => {
        const invalid = await request(app).post('/api/users')
            .send({ name: '   ', email: 'not-an-email' });
        expect(invalid.status).toBe(400);
        expect(invalid.body.code).toBe('VALIDATION_ERROR');

        const created = await request(app).post('/api/users')
            .send({ name: '  Jane Doe  ', email: '  JANE@example.com  ' });
        expect(created.status).toBe(201);
        expect(created.body).toMatchObject({ name: 'Jane Doe', email: 'jane@example.com', status: 'active' });
    });

    it('returns a consistent client-safe error for malformed JSON', async () => {
        const response = await request(app).post('/api/users')
            .set('Content-Type', 'application/json')
            .send('{');

        expect(response.status).toBe(400);
        expect(response.body).toEqual({ error: 'Invalid JSON request body', code: 'INVALID_JSON' });
    });

    it('rejects duplicate emails on create and update', async () => {
        await knex('users').insert([
            { name: 'First', email: 'first@example.com' },
            { name: 'Second', email: 'second@example.com' },
        ]);
        const first = await knex('users').where({ email: 'first@example.com' }).first();
        const second = await knex('users').where({ email: 'second@example.com' }).first();
        const duplicateCreate = await request(app).post('/api/users')
            .send({ name: 'Duplicate', email: 'FIRST@example.com' });
        const duplicateUpdate = await request(app).put(`/api/users/${second.id}`)
            .send({ name: 'Second', email: 'FIRST@example.com' });
        expect(first.email).toBe('first@example.com');

        expect(duplicateCreate.status).toBe(409);
        expect(duplicateCreate.body.code).toBe('EMAIL_IN_USE');
        expect(duplicateUpdate.status).toBe(409);
        expect(duplicateUpdate.body.code).toBe('EMAIL_IN_USE');
    });

    it('filters and updates account status while validating status values', async () => {
        const [id] = await knex('users').insert({ name: 'Status User', email: 'status@example.com' });
        const updated = await request(app).put(`/api/users/${id}`)
            .send({ name: 'Status User', email: 'status@example.com', status: 'inactive' });
        const filtered = await request(app).get('/api/users?status=inactive');
        const invalid = await request(app).put(`/api/users/${id}`)
            .send({ name: 'Status User', email: 'status@example.com', status: 'disabled' });

        expect(updated.status).toBe(200);
        expect(updated.body.status).toBe('inactive');
        expect(filtered.body.users.map((user) => user.id)).toEqual([id]);
        expect(invalid.status).toBe(400);
    });

    it("preserves inactive status when updating a name without status", async () => {
        const [id] = await knex("users").insert({
            name: "Inactive Original", email: "inactive-name@example.com", status: "inactive",
        });
        const response = await request(app).put(`/api/users/${id}`)
            .send({ name: "Inactive Renamed", email: "inactive-name@example.com" });

        expect(response.status).toBe(200);
        expect(response.body.name).toBe("Inactive Renamed");
        expect(response.body.status).toBe("inactive");
    });

    it("preserves inactive status when updating an email without status", async () => {
        const [id] = await knex("users").insert({
            name: "Inactive Email", email: "old-inactive@example.com", status: "inactive",
        });
        const response = await request(app).put(`/api/users/${id}`)
            .send({ name: "Inactive Email", email: "new-inactive@example.com" });

        expect(response.status).toBe(200);
        expect(response.body.email).toBe("new-inactive@example.com");
        expect(response.body.status).toBe("inactive");
    });

    it("allows explicitly changing an inactive user to active", async () => {
        const [id] = await knex("users").insert({
            name: "Activate Me", email: "activate@example.com", status: "inactive",
        });
        const response = await request(app).put(`/api/users/${id}`)
            .send({ name: "Activate Me", email: "activate@example.com", status: "active" });

        expect(response.status).toBe(200);
        expect(response.body.status).toBe("active");
    });

    it("returns consistent JSON 404 responses for unmatched API paths", async () => {
        const basePath = await request(app).get("/api");
        const unknownPath = await request(app).get("/api/not-a-route");

        expect(basePath.status).toBe(404);
        expect(basePath.body).toEqual({ error: "API route not found", code: "NOT_FOUND" });
        expect(unknownPath.status).toBe(404);
        expect(unknownPath.body).toEqual({ error: "API route not found", code: "NOT_FOUND" });
    });

    it("returns a safe 413 response for oversized JSON request bodies", async () => {
        const response = await request(app).post("/api/users")
            .set("Content-Type", "application/json")
            .send(Buffer.alloc(1024 * 1024, 0x61));

        expect(response.status).toBe(413);
        expect(response.body).toEqual({ error: "Request body is too large", code: "PAYLOAD_TOO_LARGE" });
        expect(response.text).not.toContain("entity.too.large");
    });

    it('validates IDs and reports missing users consistently', async () => {
        const invalid = await request(app).get('/api/users/not-a-number');
        const missing = await request(app).get('/api/users/9999');
        const missingUpdate = await request(app).put('/api/users/9999')
            .send({ name: 'Missing User', email: 'missing@example.com' });

        expect(invalid.status).toBe(400);
        expect(invalid.body.code).toBe('VALIDATION_ERROR');
        expect(missing.status).toBe(404);
        expect(missing.body).toEqual({ error: 'User not found', code: 'USER_NOT_FOUND' });
        expect(missingUpdate.status).toBe(404);
    });

    it('returns a safe error response and logs diagnostics for database failures', async () => {
        const logger = jest.spyOn(console, 'error').mockImplementation(() => {});
        await knex.schema.dropTable('users');
        const response = await request(app).get('/api/users');

        expect(response.status).toBe(500);
        expect(response.body).toEqual({
            error: 'Internal server error. Please try again later.',
            code: 'INTERNAL_ERROR',
        });
        expect(logger).toHaveBeenCalled();
        expect(response.text).not.toContain('no such table');
        logger.mockRestore();
    });
});
