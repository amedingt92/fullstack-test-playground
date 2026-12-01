class UsersPage {
    constructor(page) {
        this.page = page;
        this.userList = page.locator('#userList');
        this.nameInput = page.locator('#name');
        this.emailInput = page.locator('#email');
        this.addButton = page.locator('#addUserBtn');
        this.searchInput = page.getByLabel('Search by name or email');
        this.statusFilter = page.getByLabel('Account status');
        this.previousButton = page.locator('#previousPage');
        this.nextButton = page.locator('#nextPage');
        this.paginationInfo = page.locator('#paginationInfo');
        this.feedback = page.locator('#userFeedback');
    }

    userRow(name, email) {
        return this.userList.locator('li').filter({ hasText: name }).filter({ hasText: email });
    }

    async addUser(name, email) {
        await this.nameInput.fill(name);
        await this.emailInput.fill(email);
        await Promise.all([
            this.page.waitForResponse((response) => response.url().includes('/api/users') && response.status() === 201),
            this.addButton.click(),
        ]);
        const userRow = this.userRow(name, email);
        await userRow.waitFor();
        return userRow.getAttribute('data-id');
    }

    async editUser(id, newName, newEmail) {
        const row = this.userList.locator(`li[data-id="${id}"]`);
        let dialogCount = 0;
        const dialogHandler = async (dialog) => {
            dialogCount += 1;
            await dialog.accept(dialogCount === 1 ? newName : newEmail);
            if (dialogCount === 2) this.page.off('dialog', dialogHandler);
        };
        this.page.on('dialog', dialogHandler);

        await Promise.all([
            this.page.waitForResponse((response) => response.url().includes(`/api/users/${id}`) && response.request().method() === 'PUT'),
            row.getByRole('button', { name: /^Edit /i }).click(),
        ]);
        await this.userRow(newName, newEmail).waitFor();
    }

    async deleteUser(id) {
        const row = this.userList.locator(`li[data-id="${id}"]`);
        this.page.once('dialog', (dialog) => dialog.accept());
        await Promise.all([
            this.page.waitForResponse((response) => response.url().includes(`/api/users/${id}`) && response.status() === 200),
            row.getByRole('button', { name: /^Delete /i }).click(),
        ]);
        await row.waitFor({ state: 'detached' });
    }

    async searchFor(value) {
        await this.searchInput.fill(value);
    }

    async isUserListed(name, email) {
        return this.userRow(name, email).count().then((count) => count > 0);
    }
}

module.exports = { UsersPage };
