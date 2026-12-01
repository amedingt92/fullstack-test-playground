document.addEventListener("DOMContentLoaded", () => {
    const userList = document.getElementById("userList");
    const nameInput = document.getElementById("name");
    const emailInput = document.getElementById("email");
    const addUserForm = document.getElementById("addUserForm");
    const searchInput = document.getElementById("userSearch");
    const statusFilter = document.getElementById("statusFilter");
    const previousButton = document.getElementById("previousPage");
    const nextButton = document.getElementById("nextPage");
    const paginationInfo = document.getElementById("paginationInfo");
    const resultsCount = document.getElementById("resultsCount");
    const loadingIndicator = document.getElementById("loadingIndicator");
    const feedback = document.getElementById("userFeedback");

    const state = { page: 1, pageSize: 10, totalPages: 0, total: 0, requestSequence: 0 };
    let searchTimer;

    function showFeedback(message, type = "success") {
        feedback.textContent = message;
        feedback.className = message ? `feedback ${type}` : "feedback";
    }

    function showListMessage(message, className) {
        const item = document.createElement("li");
        item.className = className;
        item.textContent = message;
        userList.replaceChildren(item);
    }

    async function requestJson(url, options) {
        const response = await fetch(url, options);
        let body;
        try {
            body = await response.json();
        } catch {
            body = {};
        }
        if (!response.ok) throw new Error(body.error || "The request could not be completed.");
        return body;
    }

    function makeButton(label, className, onClick, accessibleLabel) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = className;
        button.textContent = label;
        if (accessibleLabel) button.setAttribute("aria-label", accessibleLabel);
        button.addEventListener("click", onClick);
        return button;
    }

    function renderUser(user) {
        const item = document.createElement("li");
        item.dataset.id = user.id;

        const details = document.createElement("div");
        details.className = "user-details";
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = user.name;
        const email = document.createElement("span");
        email.className = "email";
        email.textContent = user.email;
        details.append(name, email);

        const statusControls = document.createElement("div");
        statusControls.className = "user-status-controls";
        const statusLabel = document.createElement("label");
        statusLabel.textContent = "Status ";
        const statusSelect = document.createElement("select");
        statusSelect.className = "user-status";
        statusSelect.dataset.testid = "user-status";
        statusSelect.setAttribute("aria-label", `Status for ${user.name}`);
        for (const value of ["active", "inactive"]) {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = value;
            statusSelect.appendChild(option);
        }
        statusSelect.value = user.status;
        statusLabel.appendChild(statusSelect);
        statusSelect.addEventListener("change", () => updateStatus(user, statusSelect.value));
        statusControls.appendChild(statusLabel);

        const actions = document.createElement("div");
        actions.className = "user-actions";
        actions.append(
            makeButton("Edit", "editBtn", () => editUser(user), `Edit ${user.name}`),
            makeButton("Delete", "deleteBtn", () => deleteUser(user), `Delete ${user.name}`)
        );

        item.append(details, statusControls, actions);
        return item;
    }

    function updatePagination(pagination) {
        state.page = pagination.currentPage;
        state.pageSize = pagination.pageSize;
        state.total = pagination.total;
        state.totalPages = pagination.totalPages;
        paginationInfo.textContent = `Page ${state.page} of ${state.totalPages}`;
        resultsCount.textContent = `${state.total} ${state.total === 1 ? "user" : "users"}`;
        previousButton.disabled = state.page <= 1 || state.totalPages === 0;
        nextButton.disabled = state.totalPages === 0 || state.page >= state.totalPages;
    }

    async function loadUsers() {
        const requestSequence = ++state.requestSequence;
        const requestedPage = state.page;
        loadingIndicator.hidden = false;
        userList.setAttribute("aria-busy", "true");
        showFeedback("");

        const search = searchInput.value.trim();
        const params = new URLSearchParams({ page: String(requestedPage), limit: String(state.pageSize) });
        if (search) params.set("search", search);
        if (statusFilter.value) params.set("status", statusFilter.value);

        try {
            const result = await requestJson(`/api/users?${params.toString()}`);
            if (requestSequence !== state.requestSequence) return "stale";
            // Deleting the last item on a page can make that page disappear.
            if (result.pagination.totalPages > 0 && requestedPage > result.pagination.totalPages) {
                state.page = result.pagination.totalPages;
                return await loadUsers();
            }
            updatePagination(result.pagination);
            if (result.users.length === 0) {
                showListMessage(search ? "No users match your search." : "No users found.", "empty-state");
            } else {
                userList.replaceChildren(...result.users.map(renderUser));
            }
            return "success";
        } catch (error) {
            if (requestSequence !== state.requestSequence) return "stale";
            console.error("Error loading users:", error);
            showListMessage("Unable to load users.", "error-state");
            showFeedback(error.message || "Unable to load users. Please try again.", "error");
            return "failure";
        } finally {
            if (requestSequence === state.requestSequence) {
                loadingIndicator.hidden = true;
                userList.setAttribute("aria-busy", "false");
            }
        }
    }

    async function refreshAfterWrite(successMessage) {
        const refreshResult = await loadUsers();
        if (refreshResult === "failure") {
            showFeedback(`${successMessage} The user list could not be refreshed.`, "error");
        } else if (refreshResult === "success") {
            showFeedback(successMessage);
        }
    }

    async function createUser(event) {
        event.preventDefault();
        const name = nameInput.value.trim();
        const email = emailInput.value.trim();
        if (!name || !email) {
            showFeedback("Name and email are required.", "error");
            return;
        }

        try {
            await requestJson("/api/users", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, email }),
            });
            addUserForm.reset();
            searchInput.value = email;
            statusFilter.value = "";
            state.page = 1;
            await refreshAfterWrite("User created successfully.");
        } catch (error) {
            showFeedback(error.message || "Failed to create user.", "error");
        }
    }

    async function editUser(user) {
        const newName = window.prompt("Enter new name:", user.name);
        if (newName === null) return;
        const newEmail = window.prompt("Enter new email:", user.email);
        if (newEmail === null) return;
        if (!newName.trim() || !newEmail.trim()) {
            showFeedback("Both name and email are required.", "error");
            return;
        }

        try {
            await requestJson(`/api/users/${user.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: newName, email: newEmail, status: user.status }),
            });
            searchInput.value = newEmail.trim();
            state.page = 1;
            await refreshAfterWrite("User updated successfully.");
        } catch (error) {
            showFeedback(error.message || "Failed to update user.", "error");
        }
    }

    async function updateStatus(user, status) {
        try {
            await requestJson(`/api/users/${user.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: user.name, email: user.email, status }),
            });
            await refreshAfterWrite(`Account status changed to ${status}.`);
        } catch (error) {
            const refreshResult = await loadUsers();
            const refreshFailure = refreshResult === "failure" ? " The user list could not be refreshed." : "";
            showFeedback(`${error.message || "Failed to update account status."}${refreshFailure}`, "error");
        }
    }

    async function deleteUser(user) {
        if (!window.confirm("Are you sure you want to delete this user?")) return;
        try {
            await requestJson(`/api/users/${user.id}`, { method: "DELETE" });
            await refreshAfterWrite("User deleted successfully.");
        } catch (error) {
            showFeedback(error.message || "Failed to delete user.", "error");
        }
    }

    addUserForm.addEventListener("submit", createUser);
    searchInput.addEventListener("input", () => {
        window.clearTimeout(searchTimer);
        searchTimer = window.setTimeout(() => {
            state.page = 1;
            loadUsers();
        }, 300);
    });
    statusFilter.addEventListener("change", () => {
        state.page = 1;
        loadUsers();
    });
    previousButton.addEventListener("click", () => {
        if (state.page > 1) {
            state.page -= 1;
            loadUsers();
        }
    });
    nextButton.addEventListener("click", () => {
        if (state.page < state.totalPages) {
            state.page += 1;
            loadUsers();
        }
    });

    loadUsers();
});
