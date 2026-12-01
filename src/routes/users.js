const express = require("express");
const knex = require("../../db/db");
const {
    validateUser,
    validateUserId,
    validateUserQuery,
} = require("../utils/validation");

const router = express.Router();

/**
 * @swagger
 * components:
 *   schemas:
 *     User:
 *       type: object
 *       required: [id, name, email, status]
 *       properties:
 *         id: { type: integer, example: 1 }
 *         name: { type: string, maxLength: 100, example: Alice Smith }
 *         email: { type: string, format: email, maxLength: 100, example: alice@example.com }
 *         status: { type: string, enum: [active, inactive], example: active }
 *         created_at: { type: string, example: '2026-12-01 10:30:00' }
 *         updated_at: { type: string, example: '2026-12-01 10:30:00' }
 *     UserList:
 *       type: object
 *       properties:
 *         users:
 *           type: array
 *           items: { $ref: '#/components/schemas/User' }
 *         pagination:
 *           type: object
 *           required: [currentPage, pageSize, total, totalPages]
 *           properties:
 *             currentPage: { type: integer, example: 1 }
 *             pageSize: { type: integer, example: 10 }
 *             total: { type: integer, example: 25 }
 *             totalPages: { type: integer, example: 3 }
 *     ErrorResponse:
 *       type: object
 *       required: [error, code]
 *       properties:
 *         error: { type: string, example: 'Invalid user data' }
 *         code: { type: string, example: 'VALIDATION_ERROR' }
 *         details:
 *           type: array
 *           items: { type: string }
 */

function sendError(res, status, code, message, details) {
    const body = { error: message, code };
    if (details && details.length) body.details = details;
    return res.status(status).json(body);
}

function logDatabaseError(operation, err) {
    console.error(`User ${operation} failed`, err);
}

function isUniqueEmailError(err) {
    return err && (err.code === "SQLITE_CONSTRAINT_UNIQUE" ||
        (err.code === "SQLITE_CONSTRAINT" && /users\.email/i.test(err.message || "")));
}

function handleDatabaseError(res, operation, err) {
    logDatabaseError(operation, err);
    if (isUniqueEmailError(err)) {
        return sendError(res, 409, "EMAIL_IN_USE", "Email already in use");
    }
    return sendError(res, 500, "INTERNAL_ERROR", "Internal server error. Please try again later.");
}

async function emailInUse(email, exceptId) {
    const query = knex("users").whereRaw("LOWER(email) = LOWER(?)", [email]);
    if (exceptId !== undefined) query.whereNot("id", exceptId);
    return Boolean(await query.first());
}

/**
 * @swagger
 * /users:
 *   get:
 *     summary: Search and list users with optional status filtering and pagination.
 *     tags: [Users]
 *     parameters:
 *       - in: query
 *         name: search
 *         schema: { type: string, maxLength: 100 }
 *         description: Case-insensitive substring search across name and email; maximum 100 characters.
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [active, inactive] }
 *         description: Optional account status filter.
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, maximum: 1000000, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 10 }
 *     responses:
 *       200:
 *         description: Paginated users. Empty matches return an empty users array.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/UserList' }
 *             example:
 *               users:
 *                 - id: 1
 *                   name: Alice Smith
 *                   email: alice@example.com
 *                   status: active
 *                   created_at: '2026-12-01 10:30:00'
 *                   updated_at: '2026-12-01 10:30:00'
 *               pagination: { currentPage: 1, pageSize: 10, total: 1, totalPages: 1 }
 *       400:
 *         description: Invalid query parameter.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 *       500:
 *         description: Unexpected server or database failure.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 */
router.get("/", async (req, res) => {
    const validation = validateUserQuery(req.query);
    if (!validation.isValid) {
        return sendError(res, 400, "VALIDATION_ERROR", "Invalid query parameters", validation.errors);
    }

    const { search, status, page, limit } = validation.value;
    try {
        const filtered = () => {
            const query = knex("users");
            if (search) {
                const escapedSearch = search.replace(/[\\%_]/g, "\\$&");
                const pattern = `%${escapedSearch}%`;
                query.where((builder) => builder
                    .whereRaw("LOWER(name) LIKE LOWER(?) ESCAPE '\\'", [pattern])
                    .orWhereRaw("LOWER(email) LIKE LOWER(?) ESCAPE '\\'", [pattern]));
            }
            if (status) query.where({ status });
            return query;
        };

        const totalRow = await filtered().count({ total: "id" }).first();
        const total = Number(totalRow.total);
        const users = await filtered()
            .select("id", "name", "email", "status", "created_at", "updated_at")
            .orderBy("id", "asc")
            .limit(limit)
            .offset((page - 1) * limit);

        return res.json({
            users,
            pagination: {
                currentPage: page,
                pageSize: limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });
    } catch (err) {
        return handleDatabaseError(res, "list", err);
    }
});

/**
 * @swagger
 * /users:
 *   post:
 *     summary: Create a user. Status defaults to active.
 *     tags: [Users]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email]
 *             properties:
 *               name: { type: string, maxLength: 100 }
 *               email: { type: string, format: email, maxLength: 100 }
 *               status: { type: string, enum: [active, inactive], default: active }
 *           example: { name: Alice Smith, email: alice@example.com }
 *     responses:
 *       201:
 *         description: User created; email is trimmed and stored in lowercase, and status defaults to active.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/User' }
 *             example:
 *               id: 1
 *               name: Alice Smith
 *               email: alice@example.com
 *               status: active
 *               created_at: '2026-12-01 10:30:00'
 *               updated_at: '2026-12-01 10:30:00'
 *       400:
 *         description: Missing or invalid name, email, or status.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 *             example: { error: 'Invalid user data', code: 'VALIDATION_ERROR', details: ['Invalid email format'] }
 *       409:
 *         description: Email already exists.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 *             example: { error: 'Email already in use', code: 'EMAIL_IN_USE' }
 *       500:
 *         description: Unexpected server or database failure.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 */
router.post("/", async (req, res) => {
    const validation = validateUser(req.body);
    if (!validation.isValid) {
        const missingName = !validation.value.name;
        const missingEmail = !validation.value.email;
        const message = missingName || missingEmail ? "Name and email are required" : "Invalid user data";
        return sendError(res, 400, "VALIDATION_ERROR", message, validation.errors);
    }

    try {
        if (await emailInUse(validation.value.email)) {
            return sendError(res, 409, "EMAIL_IN_USE", "Email already in use");
        }
        const [id] = await knex("users").insert(validation.value);
        const user = await knex("users").where({ id }).first();
        return res.status(201).json(user);
    } catch (err) {
        return handleDatabaseError(res, "create", err);
    }
});

/**
 * @swagger
 * /users/{id}:
 *   get:
 *     summary: Get one user by numeric ID.
 *     tags: [Users]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer, minimum: 1 }
 *     responses:
 *       200:
 *         description: User found.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/User' }
 *       400:
 *         description: ID must be a positive integer.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 *             example: { error: 'Invalid user ID', code: 'VALIDATION_ERROR', details: ['User ID must be a positive integer'] }
 *       404:
 *         description: User ID does not exist.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 *             example: { error: 'User not found', code: 'USER_NOT_FOUND' }
 *       500:
 *         description: Unexpected server or database failure.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 */
router.get("/:id", async (req, res) => {
    const id = validateUserId(req.params.id);
    if (!id.isValid) return sendError(res, 400, "VALIDATION_ERROR", "Invalid user ID", id.errors);

    try {
        const user = await knex("users").where({ id: id.value }).first();
        if (!user) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
        return res.json(user);
    } catch (err) {
        return handleDatabaseError(res, "get", err);
    }
});

/**
 * @swagger
 * /users/{id}:
 *   put:
 *     summary: "Update a user's name, email, and optionally account status."
 *     tags: [Users]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer, minimum: 1 }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email]
 *             properties:
 *               name: { type: string, maxLength: 100 }
 *               email: { type: string, format: email, maxLength: 100 }
 *               status: { type: string, enum: [active, inactive] }
 *           example: { name: Alice Smith, email: alice@example.com, status: inactive }
 *     responses:
 *       200:
 *         description: Updated user.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/User' }
 *       400:
 *         description: Invalid ID or missing/invalid name, email, or status.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 *       404:
 *         description: User ID does not exist.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 *             example: { error: 'User not found', code: 'USER_NOT_FOUND' }
 *       409:
 *         description: Email already exists on another user.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 *             example: { error: 'Email already in use', code: 'EMAIL_IN_USE' }
 *       500:
 *         description: Unexpected server or database failure.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 */
router.put("/:id", async (req, res) => {
    const id = validateUserId(req.params.id);
    if (!id.isValid) return sendError(res, 400, "VALIDATION_ERROR", "Invalid user ID", id.errors);
    const validation = validateUser(req.body, { defaultStatus: false });
    if (!validation.isValid) {
        const missingName = !validation.value.name;
        const missingEmail = !validation.value.email;
        const message = missingName || missingEmail ? "Name and email are required" : "Invalid user data";
        return sendError(res, 400, "VALIDATION_ERROR", message, validation.errors);
    }

    try {
        const existing = await knex("users").where({ id: id.value }).first();
        if (!existing) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
        if (await emailInUse(validation.value.email, id.value)) {
            return sendError(res, 409, "EMAIL_IN_USE", "Email already in use");
        }
        const update = { ...validation.value, status: validation.value.status || existing.status };
        await knex("users").where({ id: id.value }).update(update);
        const updated = await knex("users").where({ id: id.value }).first();
        return res.json(updated);
    } catch (err) {
        return handleDatabaseError(res, "update", err);
    }
});

/**
 * @swagger
 * /users/{id}:
 *   delete:
 *     summary: Delete a user by numeric ID.
 *     tags: [Users]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer, minimum: 1 }
 *     responses:
 *       200:
 *         description: User deleted.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message: { type: string, example: 'User deleted' }
 *             example: { message: 'User deleted' }
 *       400:
 *         description: ID must be a positive integer.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 *       404:
 *         description: User ID does not exist.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 *             example: { error: 'User not found', code: 'USER_NOT_FOUND' }
 *       500:
 *         description: Unexpected server or database failure.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ErrorResponse' }
 */
router.delete("/:id", async (req, res) => {
    const id = validateUserId(req.params.id);
    if (!id.isValid) return sendError(res, 400, "VALIDATION_ERROR", "Invalid user ID", id.errors);

    try {
        const deleted = await knex("users").where({ id: id.value }).del();
        if (!deleted) return sendError(res, 404, "USER_NOT_FOUND", "User not found");
        return res.json({ message: "User deleted" });
    } catch (err) {
        return handleDatabaseError(res, "delete", err);
    }
});

module.exports = router;
