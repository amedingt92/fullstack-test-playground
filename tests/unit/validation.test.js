const {
    validateUser,
    validateUserId,
    validateUserQuery,
} = require('../../src/utils/validation');

describe('User Validation', () => {
    it('should pass with valid data', () => {
        const data = { name: 'John Doe', email: 'john@example.com' };
        const result = validateUser(data);
        expect(result.isValid).toBe(true);
        expect(result.errors).toEqual([]);
    });

    it('should fail when name is missing', () => {
        const data = { email: 'john@example.com' };
        const result = validateUser(data);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Name is required');
    });

    it('should fail when email is missing', () => {
        const data = { name: 'John Doe' };
        const result = validateUser(data);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Email is required');
    });

    it('should fail with invalid email format', () => {
        const data = { name: 'John Doe', email: 'not-an-email' };
        const result = validateUser(data);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Invalid email format');
    });

    it('should fail when name exceeds max length', () => {
        const longName = 'A'.repeat(101);
        const data = { name: longName, email: 'test@example.com' };
        const result = validateUser(data);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Name must be 100 characters or less');
    });

    it('should fail when name contains invalid characters', () => {
        const data = { name: 'John123', email: 'test@example.com' };
        const result = validateUser(data);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("Name contains invalid characters. Only letters, spaces, hyphens (-), and apostrophes (') are allowed.");
    });

    it('should fail when email exceeds max length', () => {
        const longEmail = 'a'.repeat(91) + '@example.com'; // total 101 chars
        const data = { name: 'John Doe', email: longEmail };
        const result = validateUser(data);
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Email must be 100 characters or less');
    });

    it('trims names and emails and defaults status to active', () => {
        const result = validateUser({ name: '  Jane Doe  ', email: '  JANE@example.com  ' });
        expect(result.isValid).toBe(true);
        expect(result.value).toEqual({ name: 'Jane Doe', email: 'jane@example.com', status: 'active' });
    });

    it("can omit the default status for update validation", () => {
        const result = validateUser({ name: "Jane Doe", email: "jane@example.com" }, { defaultStatus: false });
        expect(result.isValid).toBe(true);
        expect(result.value).toEqual({ name: "Jane Doe", email: "jane@example.com" });
    });

    it('rejects whitespace-only names and invalid statuses', () => {
        const result = validateUser({ name: '   ', email: 'jane@example.com', status: 'pending' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Name is required');
        expect(result.errors).toContain('Status must be either active or inactive');
    });

    it('rejects a non-object request body and unexpected fields', () => {
        expect(validateUser(null).isValid).toBe(false);
        expect(validateUser({ name: 'Jane', email: 'jane@example.com', role: 'admin' }).errors)
            .toContain('Unexpected field: role');
    });
});

describe('User query and ID validation', () => {
    it('uses default pagination values', () => {
        expect(validateUserQuery({}).value).toEqual({ search: '', status: undefined, page: 1, limit: 10 });
    });

    it('accepts valid filters and the maximum page size', () => {
        const result = validateUserQuery({ search: ' Jane ', status: 'inactive', page: '2', limit: '100' });
        expect(result.isValid).toBe(true);
        expect(result.value).toEqual({ search: 'Jane', status: 'inactive', page: 2, limit: 100 });
    });

    it.each([
        [{ page: '0' }, 'Page must be a positive integer'],
        [{ page: '1.2' }, 'Page must be a positive integer'],
        [{ page: "1000001" }, "Page must be 1000000 or less"],
        [{ limit: '101' }, 'Limit must be 100 or less'],
        [{ status: 'pending' }, 'Status must be either active or inactive'],
        [{ search: ['Jane'] }, 'Search must be a string'],
    ])('rejects invalid query values %#', (query, expectedError) => {
        expect(validateUserQuery(query).errors).toContain(expectedError);
    });

    it.each([
        ['1', true],
        ['0', false],
        ['1.5', false],
        ['abc', false],
        ['9007199254740992', false],
    ])('validates user ID %s', (id, expected) => {
        expect(validateUserId(id).isValid).toBe(expected);
    });
});
