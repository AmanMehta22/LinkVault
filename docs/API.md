# API Reference

Base URL: `http://localhost:8000` locally, or `https://linkvault-yerp.onrender.com` for the deployed API.

All request and response bodies are JSON (`Content-Type: application/json`).

> The examples use bash syntax. On Windows PowerShell, call `curl.exe` (the bare `curl` alias maps to `Invoke-WebRequest`, which does not accept these flags), assign variables with `$API = "..."`, and use a backtick for line continuation.

- [Conventions](#conventions)
- [Authentication](#authentication)
- [Status codes](#status-codes)
- [Users](#users)
  - [Health](#get-usershealth)
  - [Register](#post-usersregisteruser)
  - [Login](#post-usersloginuser)
  - [Current user](#get-usersgetuser)
  - [Refresh token](#post-usersrefreshtoken)
  - [Logout](#post-userslogoutuser)
- [URLs](#urls)
  - [Create short URL](#post-urlgenerateshortid)
  - [List links](#get-urlgetuserurls)
  - [Redirect](#get-urlredirectshortid)
  - [Analytics](#get-urlanalyticsshortid)
  - [Delete](#delete-urldeleteshortid)
- [Data models](#data-models)

---

## Conventions

### Success envelope

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Human-readable message",
  "data": {}
}
```

`statusCode` mirrors the HTTP status. `data` may be an object, an array, or a string (`/users/health`).

### Error envelope

```json
{
  "success": false,
  "message": "URL not found",
  "errors": []
}
```

- `message` is safe to display for `4xx`.
- `5xx` responses always return `"Internal Server Error"`; details are logged server-side only.
- Unmatched routes return `404` with `"Route <path> not found"`.

### Dates and IDs

- Timestamps are ISO 8601 strings (`createdAt`, `updatedAt`).
- `_id` and `createdBy` are MongoDB ObjectId strings.
- `shortId` is 8 characters from `A–Z a–z 0–9 _ -`.

---

## Authentication

Two JWTs are issued on register, login and refresh:

| Cookie | Lifetime | Purpose |
|---|---|---|
| `accessToken` | `ACCESS_TOKEN_EXPIRY` (example: `1d`) | Authorises protected requests |
| `refreshToken` | `REFRESH_TOKEN_EXPIRY` (example: `7d`) | Obtains a new token pair |

Cookie attributes: `HttpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV=production`. They are session cookies (no `Max-Age`), so they end when the browser session ends. Tokens are never included in JSON.

Protected endpoints accept either:

```
Cookie: accessToken=<jwt>
```

or

```
Authorization: Bearer <jwt>
```

The Bearer token is checked first; the cookie is the fallback. An invalid or missing token returns `401 Invalid access token`.

Refresh rotation: each successful refresh issues a **new** refresh token with a unique `jti`, stores it on the user, and invalidates the previous one. Replaying an old refresh token returns `401 Refresh token is invalid or revoked`.

---

## Status codes

| Code | Meaning in this API |
|---|---|
| `200` | Success (including idempotent create) |
| `201` | User registered |
| `302` | Short link redirect |
| `400` | Validation error |
| `401` | Missing, invalid or revoked credentials |
| `404` | Unknown route, or link not found / not owned by the caller |
| `409` | Username or email already exists |
| `500` | Unexpected server error (message masked) |

---

## Users

### `GET /users/health`

Public liveness probe. Does not query the database.

```bash
curl http://localhost:8000/users/health
```

`200 OK`

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Success",
  "data": "Server is running"
}
```

---

### `POST /users/registerUser`

Creates an account and starts a session. Sends both auth cookies.

| Field | Type | Rules |
|---|---|---|
| `fullName` | string | Required, trimmed |
| `username` | string | Required, unique, trimmed, lowercased |
| `email` | string | Required, valid email format (max 254 characters), unique, trimmed, lowercased |
| `password` | string | Required, at least 8 characters |

`username` and `email` are trimmed and lowercased before the duplicate check. `email` must contain a local part, an `@`, and a dotted domain.

```bash
curl -i -c cookies.txt -X POST http://localhost:8000/users/registerUser \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "Ada Lovelace",
    "username": "ada",
    "email": "ada@example.com",
    "password": "correct-horse-battery"
  }'
```

`201 Created`

```json
{
  "statusCode": 201,
  "success": true,
  "message": "user created successfully",
  "data": {
    "user": {
      "_id": "665f1c2a10114a1a9a111111",
      "fullName": "Ada Lovelace",
      "username": "ada",
      "email": "ada@example.com",
      "createdAt": "2026-01-01T10:00:00.000Z",
      "updatedAt": "2026-01-01T10:00:00.000Z"
    }
  }
}
```

Errors

| Status | Message |
|---|---|
| `400` | `All fields are required` |
| `400` | `Invalid Mail` |
| `400` | `Email is too long` |
| `400` | `Password must be at least 8 characters` |
| `409` | `user already exist` |

`password` and `refreshToken` are never present in the response.

---

### `POST /users/loginUser`

Accepts **either** `email` **or** `username`, plus `password`. The identifier is trimmed and lowercased before lookup. When `email` is supplied, its format is validated first, so a malformed address returns `400` instead of `401`.

```bash
curl -i -c cookies.txt -X POST http://localhost:8000/users/loginUser \
  -H "Content-Type: application/json" \
  -d '{"email":"ada@example.com","password":"correct-horse-battery"}'
```

`200 OK`

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Success",
  "data": {
    "user": {
      "_id": "665f1c2a10114a1a9a111111",
      "fullName": "Ada Lovelace",
      "username": "ada",
      "email": "ada@example.com"
    }
  }
}
```

Errors

| Status | Message |
|---|---|
| `400` | `Provide either username or email` |
| `400` | `Invalid Username` |
| `400` | `password is mandatory` |
| `400` | `Enter a valid mail` |
| `400` | `Invalid Mail` |
| `400` | `Email is too long` |
| `401` | `Invalid username/email or password` |

---

### `GET /users/getUser`

Returns the authenticated user. `data` is the user object directly.

```bash
curl -b cookies.txt http://localhost:8000/users/getUser
```

`200 OK`

```json
{
  "statusCode": 200,
  "success": true,
  "message": "User fetched successfully",
  "data": {
    "_id": "665f1c2a10114a1a9a111111",
    "fullName": "Ada Lovelace",
    "username": "ada",
    "email": "ada@example.com",
    "createdAt": "2026-01-01T10:00:00.000Z",
    "updatedAt": "2026-01-01T10:00:00.000Z"
  }
}
```

Errors: `401 Invalid access token`.

---

### `POST /users/refreshToken`

Reads the `refreshToken` cookie, validates it against the stored value, and rotates both tokens.

```bash
curl -i -b cookies.txt -c cookies.txt -X POST http://localhost:8000/users/refreshToken
```

`200 OK`

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Token refreshed successfully",
  "data": {}
}
```

Errors

| Status | Message |
|---|---|
| `401` | `Unauthorized request` (no cookie) |
| `401` | `Invalid or expired refresh token` |
| `401` | `Invalid refresh token` |
| `401` | `Refresh token is invalid or revoked` |

---

### `POST /users/logoutUser`

Requires a valid access token. Clears the stored refresh token and expires both cookies.

```bash
curl -i -b cookies.txt -X POST http://localhost:8000/users/logoutUser
```

`200 OK`

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Logged Out Successfully",
  "data": {}
}
```

Errors: `401 Invalid access token`.

---

## URLs

All URL management endpoints require authentication. Results are scoped to the authenticated user: another user's links behave as `404`.

### `POST /url/generateShortId`

Creates a short link, or returns the existing one for the same user and target.

| Field | Type | Rules |
|---|---|---|
| `url` | string | Required. `http`/`https`; `https://` added if the scheme is omitted |

```bash
curl -s -b cookies.txt -X POST http://localhost:8000/url/generateShortId \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com/docs"}'
```

`200 OK` — new link

```json
{
  "statusCode": 200,
  "success": true,
  "message": "URL Shortened Successfully",
  "data": {
    "_id": "665f1c2a10114a1a9a222222",
    "shortId": "V1StGXR8",
    "redirectURL": "https://example.com/docs",
    "createdBy": "665f1c2a10114a1a9a111111",
    "visitCount": 0,
    "visitHistory": [],
    "createdAt": "2026-01-01T10:05:00.000Z",
    "updatedAt": "2026-01-01T10:05:00.000Z",
    "shortUrl": "http://localhost:8000/url/redirect/V1StGXR8",
    "alreadyExists": false
  }
}
```

`200 OK` — duplicate

```json
{
  "statusCode": 200,
  "success": true,
  "message": "URL already shortened",
  "data": {
    "shortId": "V1StGXR8",
    "shortUrl": "http://localhost:8000/url/redirect/V1StGXR8",
    "alreadyExists": true
  }
}
```

Errors

| Status | Message |
|---|---|
| `400` | `URL is required` |
| `400` | `Invalid URL` |
| `400` | `Only http and https URLs are allowed` |
| `401` | `Invalid access token` |

Notes

- `shortUrl` uses `BASE_URL` when set, otherwise the request's protocol and host.
- Duplicate detection uses the **normalised** URL, so `example.com` and `https://example.com/` resolve to the same link.

---

### `GET /url/getUserURLs`

| Query | Default | Limits |
|---|---|---|
| `page` | `1` | Positive integer |
| `limit` | `20` | 1–100 |

Sorted newest first. Returns raw URL documents (without the computed `shortUrl`).

```bash
curl -s -b cookies.txt "http://localhost:8000/url/getUserURLs?page=1&limit=10"
```

`200 OK`

```json
{
  "statusCode": 200,
  "success": true,
  "message": "URLs fetched successfully",
  "data": {
    "urls": [
      {
        "_id": "665f1c2a10114a1a9a222222",
        "shortId": "V1StGXR8",
        "redirectURL": "https://example.com/docs",
        "createdBy": "665f1c2a10114a1a9a111111",
        "visitCount": 3,
        "visitHistory": [{ "timestamp": "2026-01-01T10:10:00.000Z", "_id": "..." }],
        "createdAt": "2026-01-01T10:05:00.000Z",
        "updatedAt": "2026-01-01T10:10:00.000Z"
      }
    ],
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

Errors: `401 Invalid access token`.

---

### `GET /url/redirect/:shortId`

Public. Atomically increments `visitCount`, appends a visit timestamp (history capped at the latest 50), and redirects.

```bash
curl -i http://localhost:8000/url/redirect/V1StGXR8
```

`302 Found`

```
Location: https://example.com/docs
```

Errors: `404 URL not found` (JSON body).

---

### `GET /url/analytics/:shortId`

```bash
curl -s -b cookies.txt http://localhost:8000/url/analytics/V1StGXR8
```

`200 OK`

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Analytics fetched successfully",
  "data": {
    "shortId": "V1StGXR8",
    "redirectURL": "https://example.com/docs",
    "createdBy": "665f1c2a10114a1a9a111111",
    "visitHistory": [{ "timestamp": "2026-01-01T10:10:00.000Z", "_id": "665f1c2a10114a1a9a333333" }],
    "visitCount": 1
  }
}
```

Errors: `401 Invalid access token`, `404 URL not found`.

---

### `DELETE /url/delete/:shortId`

Deletes the link if it belongs to the caller.

```bash
curl -i -b cookies.txt -X DELETE http://localhost:8000/url/delete/V1StGXR8
```

`200 OK`

```json
{
  "statusCode": 200,
  "success": true,
  "message": "URL deleted successfully",
  "data": {
    "shortId": "V1StGXR8",
    "redirectURL": "https://example.com/a-very-long-url",
    "deleted": true
  }
}
```

Errors: `401 Invalid access token`, `404 URL not found`.

---

## Data models

### User

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary key |
| `fullName` | string | Required |
| `username` | string | Required, unique, lowercase |
| `email` | string | Required, unique, lowercase, valid format, max 254 characters |
| `password` | string | bcrypt hash, never serialised |
| `refreshToken` | string \| null | Current refresh token, never serialised |
| `createdAt`, `updatedAt` | Date | Automatic timestamps |

### URL

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Primary key |
| `shortId` | string | Required, unique, 8 characters |
| `redirectURL` | string | Required, normalised `http`/`https` URL |
| `createdBy` | ObjectId → User | Required, owner |
| `visitCount` | number | Default `0`, incremented on redirect |
| `visitHistory` | `{ timestamp }[]` | Latest 50 visits |
| `createdAt`, `updatedAt` | Date | Automatic timestamps |

Indexes: `shortId` (unique), `(createdBy, createdAt)` for listing, `(createdBy, redirectURL)` unique for deduplication, plus unique indexes on `username` and `email`.
