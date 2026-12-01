# Fullstack Test Playground

A small full-stack user management application for practicing JavaScript, Express, SQLite, API design, and automated testing. This repository extends the original [fullstack-test-playground](https://github.com/amedingt92/fullstack-test-playground) project; the original CRUD app, static pages, and testing tools remain the foundation.

This project is a learning/demo application. It is not deployed and its login is not production authentication.

## Features

### Inherited project functionality

- Express REST API with user create, read, update, and delete operations.
- SQLite persistence managed with Knex migrations and seeds.
- Static HTML, CSS, and vanilla JavaScript pages for the user dashboard and demo login.
- Swagger UI, Jest/Supertest tests, and Playwright end-to-end tests.

### Added in this fork

- Case-insensitive user search across name and email.
- Status filtering and page/limit pagination with total counts.
- Active/inactive account status, including a migration that defaults existing records to active.
- Reusable request validation, duplicate email checks on create/update, numeric ID checks, and safe JSON API errors.
- Dashboard search, filtering, pagination, status updates, loading/empty/error feedback, and safe DOM rendering.
- In-memory SQLite isolation for Jest and a test-only server procedure for Playwright.

## Technology

- Node.js 22 and Express 5
- SQLite and Knex.js
- HTML, CSS, and vanilla JavaScript
- Jest and Supertest
- Playwright
- Swagger/OpenAPI

## Project structure

```text
db/
  migrations/                 Knex schema migrations
  seeds/                      Development seed data
src/
  app.js                      Express app, API mounts, and static serving
  routes/                     API routes and Swagger annotations
  utils/                      Reusable validation
  public/                     HTML, CSS, and browser JavaScript
tests/
  unit/                       Validation tests
  integration/                Supertest API and migration tests
  e2e/                        Playwright specs, page objects, and test server
docs/                         Architecture and testing notes
knexfile.js                   Development, test, and production DB configuration
server.js                     HTTP server entry point
```

## Prerequisites

- Node.js 22
- npm
- Playwright's Chromium browser to run E2E tests

## Install and run locally

Install the locked dependencies:

```bash
npm ci
```

Apply development migrations, then start the server:

```bash
npm run db:migrate
npm start
```

The app listens on port `3000` by default. Set `PORT` to use a different port. Visit:

- Frontend: <http://localhost:3000>
- Dashboard: <http://localhost:3000/dashboard.html>
- Swagger UI: <http://localhost:3000/api-docs>

The server does **not** run migrations automatically. Apply migrations explicitly before using the API with a new or changed database.

## Environment and database configuration

The app reads process environment variables directly; it does not load `.env` files. [.env.example](.env.example) is a reference template, not an automatically loaded configuration file.

| Variable | Development | Test | Production |
| --- | --- | --- | --- |
| `NODE_ENV` | Defaults to `development` | Set to `test` by Jest and the E2E test server | Set to `production` |
| `PORT` | Optional; defaults to `3000` | E2E server uses `3000` | Set by the hosting environment or explicitly |
| `DATABASE_PATH` | Optional SQLite path; relative paths resolve from the project directory | Ignored; test DB is in-memory | Required absolute path to a writable SQLite file on persistent storage |

Without `DATABASE_PATH`, development uses `dev.sqlite3` in the project directory. The test configuration always uses an in-memory database. Production fails during configuration loading if `DATABASE_PATH` is missing or relative; it never falls back to the development database.

To create a fresh development database, run `npm run db:migrate`. The optional seed file inserts sample users and first deletes all rows, so only run it against a disposable development database:

```bash
npx knex seed:run
```

## REST API

All user routes are mounted at `/api/users`. Swagger UI is available at `/api-docs`; its OpenAPI server base is `/api`.

| Method | Endpoint | Behavior |
| --- | --- | --- |
| `GET` | `/api/users` | Search/filter and list users with pagination |
| `GET` | `/api/users/:id` | Get one user |
| `POST` | `/api/users` | Create a user |
| `PUT` | `/api/users/:id` | Update name/email and optionally status |
| `DELETE` | `/api/users/:id` | Delete a user |

### Search, status filter, and pagination

`GET /api/users` accepts:

| Parameter | Meaning | Rules |
| --- | --- | --- |
| `search` | Case-insensitive substring search across name and email | Optional string, up to 100 characters |
| `status` | Filter by account status | Optional: `active` or `inactive` |
| `page` | One-based page number | Optional integer from `1` through `1000000`; defaults to `1` |
| `limit` | Records per page | Optional integer from `1` through `100`; defaults to `10` |

Filters can be combined. Records have stable ascending ID order. Invalid or unknown query parameters return `400`.

```http
GET /api/users?search=alice&status=active&page=1&limit=10
```

Response:

```json
{
  "users": [
    {
      "id": 1,
      "name": "Alice Smith",
      "email": "alice@example.com",
      "status": "active",
      "created_at": "2026-12-01 10:30:00",
      "updated_at": "2026-12-01 10:30:00"
    }
  ],
  "pagination": {
    "currentPage": 1,
    "pageSize": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

No matches return `"users": []`, `total: 0`, and `totalPages: 0`.

### Create and update users

Create a user; status defaults to `active`:

```http
POST /api/users
Content-Type: application/json
```

```json
{
  "name": "Alice Smith",
  "email": "ALICE@example.com"
}
```

Name and email are trimmed; email is stored in lowercase. Names are limited to 100 characters and letters, spaces, hyphens, and apostrophes. Email is limited to 100 characters and must have a valid basic email format. `status` may be supplied as `active` or `inactive`.

Update requires both `name` and `email`; status is optional. The same route supports a status change while preserving the other user fields:

```http
PUT /api/users/1
Content-Type: application/json
```

```json
{
  "name": "Alice Smith",
  "email": "alice@example.com",
  "status": "inactive"
}
```

### Errors

Errors use a consistent JSON shape. Validation errors may include a `details` array:

```json
{
  "error": "Invalid user data",
  "code": "VALIDATION_ERROR",
  "details": ["Invalid email format"]
}
```

| HTTP status | Meaning |
| --- | --- |
| `400` | Invalid request body, JSON, ID, or query parameter |
| `404` | User ID is valid but no matching user exists |
| `409` | Email is already used by another user |
| `500` | Unexpected server/database error; internal DB details are not returned |

## Swagger / OpenAPI

Open the interactive documentation at <http://localhost:3000/api-docs>. It documents the `/api` server prefix, all five user endpoints, query parameters, status values, request/response examples, and error codes.

## Tests and code checks

Jest and Supertest run against an in-memory SQLite database selected before test modules load:

```bash
npm test -- --runInBand
npm run test:unit
npm run test:integration
```

Playwright assumes the app is running at `http://localhost:3000`. The test server applies migrations to in-memory SQLite and never opens `dev.sqlite3`. Start it in one terminal, then run the E2E tests in another:

```bash
node tests/e2e/start-test-server.js
```

```bash
npx playwright install chromium   # one-time browser setup
npm run test:e2e
```

Stop the test server with Ctrl+C after the E2E run. Additional commands:

```bash
npm run lint
npm run test:e2e:report
```

## Deployment preparation and SQLite requirements

This repository is prepared for deployment configuration but has **not** been deployed. No hosting platform is selected. Any chosen host must provide persistent writable storage for SQLite.

Before starting a production instance:

1. Attach a persistent volume and create its database directory.
2. Set `NODE_ENV=production`, `DATABASE_PATH` to an **absolute path** on that volume, and `PORT` to the port supplied by the host.
3. Ensure the application process can create and write the database file and SQLite journal/WAL files in that directory.
4. Run migrations once as a release/deployment step with the same production environment and database path.
5. Start the application with `npm start`.

Example on a POSIX host (replace the path with the host's mounted persistent volume):

```bash
export NODE_ENV=production
export DATABASE_PATH=/var/lib/fullstack-test-playground/users.sqlite3
export PORT=3000
npm run db:migrate
npm start
```

Example in PowerShell:

```powershell
$env:NODE_ENV = "production"
$env:DATABASE_PATH = "D:\app-data\fullstack-test-playground\users.sqlite3"
$env:PORT = "3000"
npm.cmd run db:migrate
npm.cmd start
```

Ephemeral filesystems can erase the SQLite database when an instance restarts or is replaced. Multiple app instances sharing a local SQLite file can encounter file-locking and filesystem coordination limits; a shared network volume does not automatically make SQLite a reliable horizontally scaled database. Back up the persistent database and validate the host's storage semantics before using real data.

## Security limitations

- The login page contains hardcoded demo credentials (`admin` / `password123`) and stores a client-side localStorage flag. It is only a UI demonstration and does not protect API routes.
- The user CRUD API has no authentication or authorization. Anyone who can reach it can read, add, change, or delete users.
- The UI and API are served from the same origin. No CORS policy is configured; add a narrow policy only if a separate trusted frontend origin is introduced.
- Do not put secrets in source control. Real `.env`-style files and local SQLite files are ignored; `.env.example` contains placeholders only. The app does not load dotenv files automatically.
- API errors avoid exposing raw database messages, while diagnostic errors are logged server-side.

## License

MIT. See [LICENSE](LICENSE).
