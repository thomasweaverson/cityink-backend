# cityink Backend (MVP)

## 1. Backend Purpose

cityink is a personal interactive world map. The backend is responsible for:

- user registration and authentication by email and password;
- persistent session storage;
- one map per user;
- storing geometric objects in GeoJSON format (points, lines, polygons and multi-geometries);
- creating, retrieving, updating and deleting map objects;
- verifying that the map and its objects belong to the current user (IDOR protection);
- validating incoming data, including GeoJSON structure validation.

The backend accepts and returns GeoJSON Features compatible with a future React + TypeScript client (MapLibre GL JS + Terra Draw). The server does not depend on any specific rendering library.

## 2. Technologies

| Technology | Purpose |
|---|---|
| Node.js 24 LTS | Runtime |
| TypeScript (strict) | Primary language |
| Fastify 5 | HTTP server |
| PostgreSQL 17 | Database |
| Prisma ORM 7 + `@prisma/adapter-pg` | Database access, migrations |
| Better Auth 1.7 | Registration, sign-in, sessions, cookies |
| Zod 4 | Validation of env, request bodies, GeoJSON |
| Docker Compose | Local PostgreSQL |
| Vitest 5 | Automated API tests |
| REST API | Interaction with future Frontend |

## 3. Environment Requirements

- Windows 11 with WSL2 (Ubuntu 24.04 LTS) — primary development is done inside WSL2;
- Node.js 24 LTS and npm (inside WSL2);
- Docker Desktop with WSL2 integration (or Docker Engine inside WSL2) and Docker Compose;
- Git (optional);
- free port `3000` for the Backend and port `5433` on localhost for PostgreSQL.

> In this project PostgreSQL is mapped to `localhost:5433` (5432 inside the container) to avoid conflicts with other local databases on 5432. If port 5432 is free, you can change `docker-compose.yml` and `DATABASE_URL`/`TEST_DATABASE_URL` to 5432.

## 4. WSL2 Setup

1. Install WSL2 and Ubuntu (if not already installed), in PowerShell as administrator:

   ```powershell
   wsl --install -d Ubuntu-24.04
   ```

2. Enable WSL2 integration in Docker Desktop: **Settings → Resources → WSL Integration → Ubuntu-24.04**.

3. Open the Ubuntu terminal and install Node.js 24 LTS via `nvm` (requires no sudo):

   ```bash
   curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
   source ~/.nvm/nvm.sh
   nvm install 24
   node -v
   npm -v
   ```

4. Verify Docker inside WSL2:

   ```bash
   docker --version
   docker compose version
   ```

5. Navigate to the project directory. If the project is located on the Windows drive (`C:\IT\VIBE\cityink-backend`), in WSL2 it is available as `/mnt/c/IT/VIBE/cityink-backend`:

   ```bash
   cd /mnt/c/IT/VIBE/cityink-backend
   ```

   Working from `/mnt/c/...` is allowed, but file operations are slower than on the native WSL filesystem (`~/...`).

## 5. Running PostgreSQL via Docker Compose

The `docker-compose.yml` file contains the `postgres` service (`postgres:17.6-alpine` image), persistent volume `cityink_pgdata`, healthcheck, `restart: unless-stopped`, port mapping `127.0.0.1:5433:5432` and the init script `prisma/init-test-db.sql`, which creates the `cityink_test` test database on first start.

```bash
# from the project root, after creating .env (see section 7)
docker compose up -d
docker compose ps
```

The expected state of the `cityink-postgres` container is `Up (healthy)`.

Useful commands:

```bash
docker compose logs -f postgres    # logs
docker compose stop                # stop, data is preserved in the volume
docker compose down                # stop and remove the container, the volume is preserved
docker compose down -v             # also remove the data volume (full database reset)
```

Check the connection:

```bash
docker exec cityink-postgres pg_isready -U cityink -d cityink
```

## 6. Installing Dependencies

```bash
npm install
```

Notes:

- The project uses npm 11.21+, where dependency install scripts are blocked by default. `package.json` already includes the `allowScripts` block for `prisma`, `@prisma/engines` and `esbuild`, so the required scripts will run during a normal `npm install`.
- If npm still reports blocked scripts, run:

  ```bash
  npm install-scripts approve prisma @prisma/engines esbuild
  npm rebuild
  ```

- The Prisma CLI requires internet access on first installation (downloading schema-engine). If WSL2 has no internet access (for example, due to a VPN or firewall), disable the VPN or configure WSL2 networking.

## 7. Configuring `.env`

Create a local `.env` from the template:

```bash
cp .env.example .env
```

Fill in the values:

```env
NODE_ENV=development
PORT=3000
HOST=0.0.0.0

POSTGRES_PASSWORD=<password_for_postgres>
DATABASE_URL=postgresql://cityink:<password_for_postgres>@localhost:5433/cityink?schema=public
TEST_DATABASE_URL=postgresql://cityink:<password_for_postgres>@localhost:5433/cityink_test?schema=public

BETTER_AUTH_SECRET=<random_string_at_least_32_characters_long>
BETTER_AUTH_URL=http://localhost:3000

FRONTEND_URL=http://localhost:5173
```

Recommendations:

- Generate `POSTGRES_PASSWORD` and `BETTER_AUTH_SECRET` randomly, for example:

  ```bash
  openssl rand -base64 32
  ```

- The password in `DATABASE_URL` / `TEST_DATABASE_URL` must match `POSTGRES_PASSWORD`; special characters must be URL-encoded (it is easier to use `base64url`/hex characters).
- `BETTER_AUTH_SECRET` is required and must be at least 32 characters long — the server will not start with an invalid configuration.
- `.env` is added to `.gitignore`; real secrets must not be committed. Only `.env.example` with placeholders is stored in the repository.
- `POSTGRES_PASSWORD` is read by Docker Compose from `.env` when starting the container, so `.env` must be created before `docker compose up -d`.

## 8. Running Prisma Migrations

```bash
npx prisma generate          # generate Prisma Client in src/generated/prisma
npx prisma migrate dev       # apply migrations to cityink (dev)
```

To apply existing migrations without creating a new one:

```bash
npm run db:deploy
```

For the test database, migrations are applied automatically before running `npm test`. Manually:

```bash
DATABASE_URL="postgresql://cityink:<password>@localhost:5433/cityink_test?schema=public" npx prisma migrate deploy
```

## 9. Running the Backend in Development Mode

```bash
npm run dev
```

The server starts at `http://localhost:3000` (host `0.0.0.0`) with hot-reload via `tsx watch`. Check:

```bash
curl http://localhost:3000/health
# {"status":"ok","database":"ok"}
```

Build and run the built version:

```bash
npm run build
npm start
```

## 10. Running Tests

```bash
npm test          # single Vitest run
npm run test:watch
npm run typecheck # TypeScript strict mode check
```

Tests:

- use a separate database `cityink_test` (`TEST_DATABASE_URL` variable);
- automatically apply migrations before running (`prisma migrate deploy`);
- clear tables before each test;
- run sequentially (`fileParallelism: false`) so they do not interfere with each other;
- boot the application via `buildApp()` and use `app.inject()`.

If the PostgreSQL volume was created before `prisma/init-test-db.sql` existed, the test database might not have been created. Create it manually:

```bash
docker exec cityink-postgres psql -U cityink -d cityink -c "CREATE DATABASE cityink_test;"
```

## 11. List of API Endpoints

Base URL: `http://localhost:3000`

### Auth (Better Auth, standard routes)

| Method | Path | Description |
|---|---|---|
| POST | `/api/auth/sign-up/email` | Sign up with email/password, automatically creates a session |
| POST | `/api/auth/sign-in/email` | Sign in with email/password |
| POST | `/api/auth/sign-out` | Sign out, deletes the current session |
| GET | `/api/auth/get-session` | Current session and user (or `null`) |

### Health

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Check the server and database connection |

### User Map (authentication required)

| Method | Path | Description |
|---|---|---|
| GET | `/api/maps/me` | Get your map (`404` if the map does not exist yet) |
| POST | `/api/maps` | Create a map (one per user; `409` on repeat) |
| PATCH | `/api/maps/me` | Rename the map |

### Map Objects (authentication required)

| Method | Path | Description |
|---|---|---|
| GET | `/api/maps/me/objects` | List objects as an array of GeoJSON Features |
| POST | `/api/maps/me/objects` | Create an object (`geometry`, optional `properties`) |
| GET | `/api/maps/me/objects/:id` | Get an object by ID |
| PATCH | `/api/maps/me/objects/:id` | Update `geometry` and/or `properties` |
| DELETE | `/api/maps/me/objects/:id` | Delete an object (`204`) |

Detailed documentation with examples is in [`API.md`](./API.md). The request collection for VS Code REST Client is in [`requests/api.http`](./requests/api.http).

## 12. Request and Response Examples

### Sign Up (cookies are saved)

```bash
curl -i -c cookies.txt -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"password1234"}'
```

`200` response:

```json
{
  "token": "...",
  "user": {
    "name": "user",
    "email": "user@example.com",
    "emailVerified": false,
    "image": null,
    "id": "..."
  }
}
```

The response also sets the `better-auth.session_token` cookie (`HttpOnly; SameSite=Lax; Path=/`).

### Creating a Map

```bash
curl -i -b cookies.txt -X POST http://localhost:3000/api/maps \
  -H "Content-Type: application/json" -d '{}'
```

`201` response:

```json
{
  "id": "e2f1c6d0-...",
  "name": "My World Map",
  "createdAt": "2026-12-15T05:00:00.000Z",
  "updatedAt": "2026-12-15T05:00:00.000Z"
}
```

### Creating a Line Object

```bash
curl -i -b cookies.txt -X POST http://localhost:3000/api/maps/me/objects \
  -H "Content-Type: application/json" -d '{
    "geometry": {
      "type": "LineString",
      "coordinates": [[13.405, 52.52], [12.373, 51.339], [11.582, 48.135]]
    },
    "properties": { "color": "#e74c3c", "width": 4, "opacity": 1 }
  }'
```

`201` response:

```json
{
  "type": "Feature",
  "id": "6f1e2d3c-...",
  "geometry": {
    "type": "LineString",
    "coordinates": [[13.405, 52.52], [12.373, 51.339], [11.582, 48.135]]
  },
  "properties": { "color": "#e74c3c", "width": 4, "opacity": 1 }
}
```

### Validation Error

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid map object data",
    "details": {
      "issues": [
        { "path": "geometry.coordinates.0", "message": "Longitude must be between -180 and 180" }
      ]
    }
  }
}
```

## 13. Authentication and Cookies Details

- **Better Auth** is used with the standard `/api/auth/*` routes; there is no separate parallel authentication system.
- Passwords are hashed with Better Auth's built-in `scrypt` and stored in the `Account` table (`providerId = "credential"`). Passwords/hashes are never returned to the client.
- Sessions are stored in PostgreSQL (`Session`) and survive server restarts.
- Session cookie: `HttpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV=production`, 7-day lifetime, renewed once per day.
- HTTP is allowed for local development (`http://localhost:3000`, `http://localhost:5173`) and cookies without `Secure`.
- `trustedOrigins` is restricted to `FRONTEND_URL`; requests from other `Origin` values to auth routes are rejected (`403 INVALID_ORIGIN`).
- CORS allows only `FRONTEND_URL` with `credentials: true`; `*` is not used.
- `auth.api.getSession()` is used to retrieve the session and verify permissions on the server; all protected routes go through the `requireAuth` preHandler.
- Better Auth's built-in rate limit: 10 attempts per minute on `/sign-in/email` and `/sign-up/email` in development/production (the limit is increased in tests). Storage is in-process memory; counters reset on restart.
- Sign-up accepts only `email` and `password`; if `name` is missing, it is derived from the part of the email before `@` (a Better Auth requirement).
- Sign-up immediately creates an authenticated session.
- Repeated sign-up with the same email returns `422 USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` (standard Better Auth behavior).
- Better Auth responses contain a `token` field (standard Better Auth behavior); passwords and hashes are not returned.

## Security and MVP Limitations

- Data ownership is determined solely by the session; `userId`/`mapId` from the request body are not accepted. An attempt to access another user's object returns `404` (the existence of the ID is not disclosed).
- GeoJSON validation: `Point`, `MultiPoint`, `LineString`, `MultiLineString`, `Polygon`, `MultiPolygon`; `[longitude, latitude]` coordinates within valid ranges; closed Polygon rings; strict objects without extra fields.
- `properties` is an arbitrary JSON object (visual settings are not restricted semantically), with a 16 KB limit, nesting depth up to 5, and the keys `__proto__`, `constructor`, `prototype` are prohibited.
- Fastify request body limit is 1 MB.
- Unified error format without stack traces; Fastify logs redact `cookie`, `authorization`, `set-cookie`.
- Out of MVP scope (not implemented): email verification, password reset, OAuth, emails, multiple maps, public maps, import/export, image uploads, WebSocket, change history, admin panel, payments, deployment.

### Known Details

- PostgreSQL `jsonb` does not preserve key order in `properties` (values and structure are fully preserved).
- `prisma` (a dev CLI dependency) has a transitive ReDoS advisory in `effect` via `@prisma/config`; no fixed Prisma 7 release is available yet, runtime dependencies are not affected.
- Better Auth returns `token` in JSON responses of the standard auth routes; hiding this field would require a separate solution if needed.

## Project Structure

```text
prisma/
├── schema.prisma
├── migrations/
└── init-test-db.sql
requests/
└── api.http
src/
├── index.ts
├── app/
│   ├── server.ts
│   ├── config.ts
│   └── plugins/
│       ├── auth.ts
│       ├── cors.ts
│       ├── error-handler.ts
│       └── prisma.ts
├── modules/
│   ├── maps/
│   └── map-objects/
└── shared/
    ├── errors/
    ├── schemas/
    ├── types/
    ├── utils/
    └── validation/
tests/
├── helpers/
├── auth/
├── maps/
└── map-objects/
```
