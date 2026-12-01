const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_PATTERN = /^[\p{L}\s'-]+$/u;
const ALLOWED_STATUSES = new Set(["active", "inactive"]);
const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_NUMBER = 1000000;

function validateUser(data, { defaultStatus = true } = {}) {
    const errors = [];
    const value = {};

    if (!data || typeof data !== "object" || Array.isArray(data)) {
        return { isValid: false, errors: ["Request body must be a JSON object"], value: {} };
    }

    if (typeof data.name !== "string" || !data.name.trim()) {
        errors.push("Name is required");
    } else {
        value.name = data.name.trim();
        if (value.name.length > 100) errors.push("Name must be 100 characters or less");
        if (!NAME_PATTERN.test(value.name)) {
            errors.push("Name contains invalid characters. Only letters, spaces, hyphens (-), and apostrophes (') are allowed.");
        }
    }

    if (typeof data.email !== "string" || !data.email.trim()) {
        errors.push("Email is required");
    } else {
        value.email = data.email.trim().toLowerCase();
        if (value.email.length > 100) errors.push("Email must be 100 characters or less");
        if (!EMAIL_PATTERN.test(value.email)) errors.push("Invalid email format");
    }

    if (data.status === undefined) {
        if (defaultStatus) value.status = "active";
    } else if (typeof data.status !== "string" || !ALLOWED_STATUSES.has(data.status)) {
        errors.push("Status must be either active or inactive");
    } else {
        value.status = data.status;
    }

    const allowedFields = new Set(["name", "email", "status"]);
    for (const field of Object.keys(data)) {
        if (!allowedFields.has(field)) errors.push(`Unexpected field: ${field}`);
    }

    return { isValid: errors.length === 0, errors, value };
}

function validateUserId(id) {
    if (typeof id !== "string" || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
        return { isValid: false, errors: ["User ID must be a positive integer"] };
    }
    return { isValid: true, errors: [], value: Number(id) };
}

function parsePositiveInteger(value, field, errors, max) {
    if (typeof value !== "string" || !/^\d+$/.test(value)) {
        errors.push(`${field} must be a positive integer`);
        return undefined;
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
        errors.push(`${field} must be a positive integer`);
        return undefined;
    }
    if (max && parsed > max) {
        errors.push(`${field} must be ${max} or less`);
        return undefined;
    }
    return parsed;
}

function validateUserQuery(query) {
    const errors = [];
    const allowedFields = new Set(["search", "status", "page", "limit"]);

    for (const field of Object.keys(query || {})) {
        if (!allowedFields.has(field)) errors.push(`Unexpected query parameter: ${field}`);
    }

    let search = "";
    if (query.search !== undefined) {
        if (typeof query.search !== "string") errors.push("Search must be a string");
        else if (query.search.length > 100) errors.push("Search must be 100 characters or less");
        else search = query.search.trim();
    }

    let status;
    if (query.status !== undefined) {
        if (typeof query.status !== "string" || !ALLOWED_STATUSES.has(query.status)) {
            errors.push("Status must be either active or inactive");
        } else status = query.status;
    }

    const page = query.page === undefined
        ? 1
        : parsePositiveInteger(query.page, "Page", errors, MAX_PAGE_NUMBER);
    const limit = query.limit === undefined
        ? DEFAULT_PAGE_SIZE
        : parsePositiveInteger(query.limit, "Limit", errors, MAX_PAGE_SIZE);

    return {
        isValid: errors.length === 0,
        errors,
        value: { search, status, page, limit },
    };
}

module.exports = {
    validateUser,
    validateUserId,
    validateUserQuery,
    MAX_PAGE_SIZE,
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_NUMBER,
};
