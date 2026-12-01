const { test, expect } = require('@playwright/test');
const { LoginPage } = require('./pages/LoginPage');
const { DashboardPage } = require('./pages/DashboardPage');
const { UsersPage } = require('./pages/UsersPage');

const browserErrorsByPage = new WeakMap();
const expectedConsoleErrorsByPage = new WeakMap();

test.describe('User Management', () => {
    test.beforeEach(async ({ page }) => {
        const browserErrors = { console: [], page: [] };
        browserErrorsByPage.set(page, browserErrors);
        page.on("console", (message) => {
            if (message.type() === "error") browserErrors.console.push(message.text());
        });
        page.on("pageerror", (error) => browserErrors.page.push(error.message));

        const login = new LoginPage(page);
        await login.goto();
        await login.login('admin', 'password123');

        const dashboard = new DashboardPage(page);
        await dashboard.navigateToUsers();
    });

    test.afterEach(async ({ page }) => {
        const browserErrors = browserErrorsByPage.get(page);
        const expected = expectedConsoleErrorsByPage.get(page) || [];
        const unexpectedConsoleErrors = browserErrors.console.filter((message) =>
            !expected.some((expectedMessage) => message.includes(expectedMessage)));
        expect({ console: unexpectedConsoleErrors, page: browserErrors.page }).toEqual({ console: [], page: [] });
    });

    test('loads the dashboard and its user controls', async ({ page }) => {
        const users = new UsersPage(page);
        await expect(page.getByRole('heading', { name: 'Users', level: 2 })).toBeVisible();
        await expect(users.searchInput).toBeVisible();
        await expect(users.statusFilter).toBeVisible();
        await expect(page.locator('#loadingIndicator')).toBeHidden();
        await expect(users.paginationInfo).toContainText('Page');
    });

    test('creates a user and searches by name and email', async ({ page }) => {
        const users = new UsersPage(page);
        const email = `search${Date.now()}@example.com`;
        await users.addUser('Searchable Person', email);
        expect(await users.isUserListed('Searchable Person', email)).toBeTruthy();

        await users.searchFor('Searchable Person');
        await expect(users.userRow('Searchable Person', email)).toBeVisible();
        await expect(users.userList.locator('li')).toHaveCount(1);

        await users.searchFor(email.toUpperCase());
        await expect(users.userRow('Searchable Person', email)).toBeVisible();
        await expect(users.userList.locator('li')).toHaveCount(1);
    });

    test('paginates filtered search results and disables boundary controls', async ({ page }) => {
        const run = Date.now();
        for (let index = 0; index < 11; index += 1) {
            const response = await page.request.post('/api/users', {
                data: { name: 'Pager Person', email: `pager${run}-${index}@example.com` },
            });
            expect(response.status()).toBe(201);
        }

        const users = new UsersPage(page);
        await users.searchFor(`pager${run}`);
        await expect(users.paginationInfo).toHaveText('Page 1 of 2');
        await expect(users.previousButton).toBeDisabled();
        await expect(users.nextButton).toBeEnabled();
        await users.nextButton.click();
        await expect(users.paginationInfo).toHaveText('Page 2 of 2');
        await expect(users.nextButton).toBeDisabled();
        await expect(users.previousButton).toBeEnabled();
    });

    test('filters users by status and updates status without changing name or email', async ({ page }) => {
        const users = new UsersPage(page);
        const email = `status${Date.now()}@example.com`;
        const id = await users.addUser('Status Person', email);
        const row = page.locator(`#userList li[data-id="${id}"]`);
        const status = row.getByTestId('user-status');

        await Promise.all([
            page.waitForResponse((response) => response.url().includes(`/api/users/${id}`) && response.request().method() === 'PUT'),
            status.selectOption('inactive'),
        ]);
        await expect(row).toContainText('Status Person');
        await expect(row).toContainText(email);
        await expect(status).toHaveValue('inactive');

        await users.statusFilter.selectOption('inactive');
        await expect(row).toBeVisible();
        await users.statusFilter.selectOption('active');
        await expect(row).toHaveCount(0);
    });

    test('shows an empty state when search has no matches', async ({ page }) => {
        const users = new UsersPage(page);
        await users.searchFor(`no-match-${Date.now()}`);
        await expect(users.userList).toContainText('No users match your search.');
        await expect(users.nextButton).toBeDisabled();
    });

    test("keeps the newest search results when an older request finishes last", async ({ page }) => {
        const suffix = Date.now();
        await page.request.post("/api/users", {
            data: { name: "Slow Search Result", email: `slow-${suffix}@example.com` },
        });
        await page.request.post("/api/users", {
            data: { name: "Fast Search Result", email: `fast-${suffix}@example.com` },
        });

        let startSlowRequest;
        let releaseSlowRequest;
        const slowRequestStarted = new Promise((resolve) => { startSlowRequest = resolve; });
        const slowRequestRelease = new Promise((resolve) => { releaseSlowRequest = resolve; });
        await page.route("**/api/users?*", async (route) => {
            const url = new URL(route.request().url());
            if (url.searchParams.get("search") === `slow-${suffix}`) {
                startSlowRequest();
                await slowRequestRelease;
            }
            await route.continue();
        });

        const users = new UsersPage(page);
        await users.searchInput.fill(`slow-${suffix}`);
        await slowRequestStarted;
        await users.searchInput.fill(`fast-${suffix}`);
        await expect(users.userRow("Fast Search Result", `fast-${suffix}@example.com`)).toBeVisible();

        const slowResponse = page.waitForResponse((response) =>
            new URL(response.url()).searchParams.get("search") === `slow-${suffix}`);
        releaseSlowRequest();
        await slowResponse;

        await expect(users.userRow("Fast Search Result", `fast-${suffix}@example.com`)).toBeVisible();
        await expect(users.userList).not.toContainText("Slow Search Result");
    });

    test("reports a successful write when its list refresh fails", async ({ page }) => {
        const users = new UsersPage(page);
        const email = `refresh${Date.now()}@example.com`;
        expectedConsoleErrorsByPage.set(page, [
            "Error loading users:",
            "Failed to load resource: the server responded with a status of 500",
        ]);
        await page.route("**/api/users?*", async (route) => {
            if (route.request().method() === "GET") {
                await route.fulfill({
                    status: 500,
                    contentType: "application/json",
                    body: JSON.stringify({ error: "Temporary list failure", code: "INTERNAL_ERROR" }),
                });
                return;
            }
            await route.continue();
        });

        await users.nameInput.fill("Refresh Failure User");
        await users.emailInput.fill(email);
        await Promise.all([
            page.waitForResponse((response) => response.url().includes("/api/users") && response.status() === 201),
            users.addButton.click(),
        ]);

        await expect(users.feedback).toHaveText("User created successfully. The user list could not be refreshed.");
        await expect(users.userList).toContainText("Unable to load users.");
    });

    test('edits a user and preserves the selected account status', async ({ page }) => {
        const users = new UsersPage(page);
        const email = `edit${Date.now()}@example.com`;
        const id = await users.addUser('Editable Person', email);
        const row = page.locator(`#userList li[data-id="${id}"]`);
        await row.getByTestId('user-status').selectOption('inactive');
        await expect(row.getByTestId('user-status')).toHaveValue('inactive');

        await users.editUser(id, 'Updated Person', `updated${Date.now()}@example.com`);
        const updatedRow = page.locator(`#userList li[data-id="${id}"]`);
        await expect(updatedRow.getByTestId('user-status')).toHaveValue('inactive');
        await expect(users.feedback).toContainText('User updated successfully.');
    });

    test('deletes a user', async ({ page }) => {
        const users = new UsersPage(page);
        const email = `delete${Date.now()}@example.com`;
        const id = await users.addUser('Delete Person', email);
        await users.deleteUser(id);
        expect(await users.isUserListed('Delete Person', email)).toBeFalsy();
        await expect(users.feedback).toContainText('User deleted successfully.');
    });
});
