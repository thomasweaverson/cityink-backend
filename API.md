# cityink API

Base URL: `http://localhost:3000`

All user routes (except the standard auth sign-up/sign-in routes) require an authenticated session. Authorization is passed via an HttpOnly cookie set by Better Auth.

## General Conventions

- Data format: `application/json; charset=utf-8`.
- `Map` and `MapObject` identifiers are UUIDs.
- A map object is returned as a GeoJSON Feature:

```json
{
  "type": "Feature",
  "id": "uuid",
  "geometry": { "type": "Point", "coordinates": [13.405, 52.52] },
  "properties": { "color": "#e74c3c", "width": 4, "opacity": 1 }
}
```

- The list of objects is returned as a JSON array of Features (not a `FeatureCollection`).
- Errors are returned in a unified format:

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

- Stack traces and internal server details are not returned to the client.

### HTTP Statuses

| Status | Meaning |
|---|---|
| 200 | Successful GET/POST/PATCH (including auth routes) |
| 201 | Object or map created |
| 204 | Object deleted (no body) |
| 400 | Invalid data / validation error (`VALIDATION_ERROR`, `BAD_REQUEST`) |
| 401 | Unauthorized request (`UNAUTHORIZED`) or invalid password |
| 403 | Forbidden `Origin` for an auth route (`INVALID_ORIGIN`) |
| 404 | Map or object not found (`MAP_NOT_FOUND`, `OBJECT_NOT_FOUND`) |
| 409 | Map already exists (`MAP_ALREADY_EXISTS`) |
| 413 | Request body too large (`PAYLOAD_TOO_LARGE`) |
| 415 | Unsupported Content-Type |
| 422 | Better Auth error when registering an existing email (`USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL`) |
| 500 | Internal error (`INTERNAL_ERROR`) |

### Request Limits

- Maximum request body size: **1 MB**.
- `properties`: a JSON object of **at most 16 KB** (16,384 bytes), nesting depth **at most 5**, keys `__proto__`, `constructor`, `prototype` are prohibited; only JSON values are allowed (string, number, boolean, null, array, object).
- Unknown fields are prohibited in JSON request bodies where applicable.
- Better Auth rate limit: 100 requests/min by default; `/sign-in/email` and `/sign-up/email` — 10 attempts/min (in `NODE_ENV=production` and `development`).

---

## 1. Authentication (Better Auth)

Standard Better Auth routes mounted at `/api/auth/*`. The `better-auth.session_token` session cookie is set automatically and stored in the database (`Session` table).

### POST /api/auth/sign-up/email

Sign up with email and password. The `name` field is optional: if not provided, the server derives it from the part of the email before `@`.

Request:

```json
{
  "email": "user@example.com",
  "password": "password1234"
}
```

Requirements: a valid email, password from 8 to 128 characters.

`200` response (also sets `Set-Cookie: better-auth.session_token=...; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`):

```json
{
  "token": "...",
  "user": {
    "name": "user",
    "email": "user@example.com",
    "emailVerified": false,
    "image": null,
    "createdAt": "2026-12-15T05:00:00.000Z",
    "updatedAt": "2026-12-15T05:00:00.000Z",
    "id": "user-id"
  }
}
```

Errors:

| Status | Code | Reason |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Invalid email or missing required fields |
| 400 | `PASSWORD_TOO_SHORT` | Password shorter than 8 characters |
| 422 | `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` | Email is already registered |
| 403 | `INVALID_ORIGIN` | `Origin` is not in `trustedOrigins` |

### POST /api/auth/sign-in/email

Sign in with email and password.

Request:

```json
{
  "email": "user@example.com",
  "password": "password1234"
}
```

`200` response:

```json
{
  "redirect": false,
  "token": "...",
  "user": {
    "name": "user",
    "email": "user@example.com",
    "emailVerified": false,
    "image": null,
    "createdAt": "2026-12-15T05:00:00.000Z",
    "updatedAt": "2026-12-15T05:00:00.000Z",
    "id": "user-id"
  }
}
```

Invalid credentials error — `401`:

```json
{
  "message": "Invalid email or password",
  "code": "INVALID_EMAIL_OR_PASSWORD"
}
```

### POST /api/auth/sign-out

Deletes the current session from the database and clears the cookie.

Request (session cookie required):

```json
{}
```

`200` response (with `Set-Cookie` having `Max-Age=0`):

```json
{
  "success": true
}
```

### GET /api/auth/get-session

Returns the current session and user, or `null` if there is no session.

`200` response with an active session:

```json
{
  "session": {
    "expiresAt": "2026-12-22T05:00:00.000Z",
    "token": "...",
    "createdAt": "2026-12-15T05:00:00.000Z",
    "updatedAt": "2026-12-15T05:00:00.000Z",
    "ipAddress": "127.0.0.1",
    "userAgent": "curl/8.5.0",
    "userId": "user-id",
    "id": "session-id"
  },
  "user": {
    "name": "user",
    "email": "user@example.com",
    "emailVerified": false,
    "image": null,
    "createdAt": "2026-12-15T05:00:00.000Z",
    "updatedAt": "2026-12-15T05:00:00.000Z",
    "id": "user-id"
  }
}
```

Without a session:

```json
null
```

---

## 2. Health

### GET /health

Checks the server and the database connection (`SELECT 1`). No authorization required.

`200` response:

```json
{
  "status": "ok",
  "database": "ok"
}
```

If the database is unavailable — `503`:

```json
{
  "status": "error",
  "database": "unavailable"
}
```

---

## 3. User Map

All routes require authentication; without/with an invalid cookie — `401 UNAUTHORIZED`:

```json
{
  "error": { "code": "UNAUTHORIZED", "message": "Authentication required" }
}
```

Each user can have only one map. The map is not created automatically during sign-up or via `GET`.

### GET /api/maps/me

Returns the current user's map.

`200` response:

```json
{
  "id": "uuid",
  "name": "My World Map",
  "createdAt": "2026-12-15T05:00:00.000Z",
  "updatedAt": "2026-12-15T05:00:00.000Z"
}
```

If the map does not exist yet — `404`:

```json
{
  "error": { "code": "MAP_NOT_FOUND", "message": "Map not found" }
}
```

### POST /api/maps

Creates the current user's map. The body is optional; a name can be provided.

Request without a body or:

```json
{
  "name": "My World Map"
}
```

The default name is `My World Map`; the string is trimmed, length 1–100 characters. Unknown fields are prohibited (`400`).

`201` response:

```json
{
  "id": "uuid",
  "name": "My World Map",
  "createdAt": "2026-12-15T05:00:00.000Z",
  "updatedAt": "2026-12-15T05:00:00.000Z"
}
```

If the map already exists — `409`:

```json
{
  "error": { "code": "MAP_ALREADY_EXISTS", "message": "Map already exists for this user" }
}
```

### PATCH /api/maps/me

Renames the current user's map.

Request:

```json
{
  "name": "My Europe Trips"
}
```

`200` response — the updated map.

Errors: `400 VALIDATION_ERROR` (empty/too long name, extra fields), `404 MAP_NOT_FOUND` (no map).

---

## 4. Map Objects

All routes require authentication and that the map belongs to the current user.

### Geometry Format

Supported GeoJSON Geometry types:

- `Point`: `coordinates: [longitude, latitude]`
- `MultiPoint`: `coordinates: [position, ...]` (at least 1 position)
- `LineString`: `coordinates: [position, position, ...]` (at least 2 positions)
- `MultiLineString`: an array of lines (at least 1 line)
- `Polygon`: an array of linear rings (at least 1 ring)
- `MultiPolygon`: an array of polygons (at least 1 polygon)

Validation rules:

- A position is strictly a tuple of two finite numbers `[longitude, latitude]`; a third coordinate (altitude) is not allowed.
- `longitude` ∈ `[-180, 180]`, `latitude` ∈ `[-90, 90]`.
- A Polygon linear ring contains at least 4 positions, and the first and last positions must match (the ring is closed).
- A geometry object strictly contains only `type` and `coordinates`; fields such as `bbox`, `crs` and others are rejected.
- Terra Draw passes rectangles and circles as `Polygon`; separate `Circle`/`Rectangle` types are not supported.
- `properties` are not restricted by visual key names; only a valid JSON structure is checked (see the limits above).

### GET /api/maps/me/objects

Returns an array of GeoJSON Features of all objects in the current user's map.

`200` response:

```json
[
  {
    "type": "Feature",
    "id": "uuid-1",
    "geometry": { "type": "Point", "coordinates": [13.405, 52.52] },
    "properties": { "color": "#e74c3c" }
  }
]
```

If there is no map — `404 MAP_NOT_FOUND`.

### POST /api/maps/me/objects

Creates an object in the current user's map. `mapId` is determined by the server from the session; passing `mapId`/`userId` is prohibited (`400`).

Request:

```json
{
  "geometry": {
    "type": "LineString",
    "coordinates": [[13.405, 52.52], [12.373, 51.339], [11.582, 48.135]]
  },
  "properties": {
    "color": "#e74c3c",
    "width": 4,
    "opacity": 1
  }
}
```

`properties` is optional; if omitted, `{}` is stored.

`201` response:

```json
{
  "type": "Feature",
  "id": "uuid",
  "geometry": {
    "type": "LineString",
    "coordinates": [[13.405, 52.52], [12.373, 51.339], [11.582, 48.135]]
  },
  "properties": {
    "color": "#e74c3c",
    "width": 4,
    "opacity": 1
  }
}
```

Errors: `400 VALIDATION_ERROR` (invalid geometry/coordinates/properties or extra fields), `404 MAP_NOT_FOUND` (map not created), `401 UNAUTHORIZED`.

### GET /api/maps/me/objects/:id

Returns an object by ID if it belongs to the current user's map.

`200` response — a GeoJSON Feature.

Errors: `400 VALIDATION_ERROR` (ID is not a UUID), `404 OBJECT_NOT_FOUND` (the object does not exist or belongs to another user).

### PATCH /api/maps/me/objects/:id

Updates the object's geometry and/or properties. At least one of the `geometry` or `properties` fields must be provided. Unknown fields (including `mapId`, `userId`) are prohibited.

Request with geometry only:

```json
{
  "geometry": {
    "type": "Point",
    "coordinates": [2.3522, 48.8566]
  }
}
```

Request with properties only (properties are replaced entirely):

```json
{
  "properties": {
    "color": "#2ecc71",
    "opacity": 0.8
  }
}
```

`200` response — the updated GeoJSON Feature.

Errors: `400 VALIDATION_ERROR` (empty body, extra fields, invalid data), `404 OBJECT_NOT_FOUND`.

### DELETE /api/maps/me/objects/:id

Deletes an object belonging to the current user's map.

`204` response with no body.

Errors: `400 VALIDATION_ERROR` (invalid UUID), `404 OBJECT_NOT_FOUND`.

---

## 5. Examples for Polygon and Point

### Point

```json
{
  "geometry": { "type": "Point", "coordinates": [13.405, 52.52] },
  "properties": { "color": "#e74c3c" }
}
```

### Polygon (closed ring)

```json
{
  "geometry": {
    "type": "Polygon",
    "coordinates": [
      [
        [13.0, 52.0],
        [14.0, 52.0],
        [14.0, 53.0],
        [13.0, 53.0],
        [13.0, 52.0]
      ]
    ]
  },
  "properties": { "color": "#2ecc71", "fillOpacity": 0.4 }
}
```

### Validation Error Examples

Invalid geometry type:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid map object data",
    "details": {
      "issues": [
        { "path": "geometry.type", "message": "Invalid option: expected one of \"Point\"|\"MultiPoint\"|\"LineString\"|\"MultiLineString\"|\"Polygon\"|\"MultiPolygon\"" }
      ]
    }
  }
}
```

Unclosed Polygon:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid map object data",
    "details": {
      "issues": [
        { "path": "geometry.coordinates.0", "message": "Linear ring must be closed (first and last positions must match)" }
      ]
    }
  }
}
```

---

## 6. User Isolation

- Access to the map and objects is always determined by the session: `userId` is taken from Better Auth `getSession()`.
- The `/api/maps/me/*` routes do not contain user IDs in the URL, so another user's map cannot be accessed via URL.
- An object is looked up with the condition `id = :id AND map.userId = currentUserId`.
- If an object belongs to another user, `404 OBJECT_NOT_FOUND` is returned — the existence of another user's ID is not disclosed.
- Attempts to pass `mapId`/`userId` in the request body are rejected by validation (`400`).
