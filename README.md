<div align="center">

# URL Shortener API

**Create, share, and track short links through a clean REST API.**

Node.js · Express 5 · MongoDB Atlas · JWT authentication

[![Node.js](https://img.shields.io/badge/Node.js-22%20%7C%2024%20%7C%2026-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)](https://expressjs.com)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/atlas)
[![JWT](https://img.shields.io/badge/Auth-JWT-000000?logo=jsonwebtokens&logoColor=white)](https://jwt.io)
[![Live API](https://img.shields.io/badge/Live%20API-Render-46E3B7?logo=render&logoColor=white)](https://linkvault-yerp.onrender.com/users/health)
[![License](https://img.shields.io/badge/License-ISC-blue.svg)](package.json)

[Live API](https://linkvault-yerp.onrender.com/users/health) · [Overview](#overview) · [How it works](#how-it-works) · [Tech stack](#tech-stack) · [Load testing](#load-testing) · [API routes](#api-routes) · [Quick start](#quick-start) · [Docs](docs/API.md)

</div>

---

> **Live API:** **[linkvault-yerp.onrender.com](https://linkvault-yerp.onrender.com/users/health)**
> Hosted on Render. The free instance may take up to a minute to wake up after inactivity.

## Overview

**URL Shortener API** is a backend service that turns long URLs into compact, shareable links and records how often each one is used. Users register, authenticate, manage their own link collection, and read per-link analytics. Anyone with a short link can follow it without an account.

It is built as a portfolio-grade backend: a layered Express application, MongoDB persistence, stateless access tokens with rotating refresh tokens, and a consistent API contract.

### What it does

| Capability | Description |
|---|---|
| **Accounts** | Register and log in with an email **or** username. Passwords are hashed with bcrypt and never returned by the API. |
| **Short links** | Normalise a URL, generate an 8-character `nanoid`, and return a ready-to-share `shortUrl`. Creating the same URL twice returns the existing link instead of a duplicate. |
| **Redirects** | `GET /url/redirect/:shortId` atomically increments the visit counter and redirects with `302`. |
| **Analytics** | Per-link visit count and a capped history of the last 50 visits. |
| **Dashboard data** | Paginated, owner-scoped list of every link a user has created. |
| **Sessions** | Short-lived access tokens plus rotating refresh tokens, delivered as `HttpOnly` cookies. |

Typical uses: a link-management dashboard, a marketing team tracking campaign links, or a personal bookmark shortener.

---

## Features

- **Layered architecture** — routes, controllers, models, middleware and utilities are separated by responsibility.
- **Two-token authentication** — 1-day access tokens, 7-day refresh tokens, rotation on every refresh.
- **Cookie-first, API-friendly** — tokens live in `HttpOnly` cookies, and protected routes also accept `Authorization: Bearer <token>`.
- **Idempotent link creation** — a unique compound index on `(createdBy, redirectURL)` prevents duplicates, including under concurrent requests.
- **Race-safe short IDs** — unique index on `shortId` with up to 3 regeneration attempts on collision.
- **Safe redirects** — only `http` and `https` targets are accepted; `javascript:` and `data:` URLs are rejected.
- **Consistent JSON contract** — every success and error uses the same envelope, produced by `ApiResponse` / `ApiError` and one central error handler.
- **Health endpoint** — `/users/health` is ready for uptime monitors and platform health checks.
- **Deployment ready** — `render.yaml` blueprint, Node version pins, `.env.example`, and a full [deployment guide](docs/DEPLOYMENT.md).

---

## How it works

### Request lifecycle

```mermaid
flowchart LR
    C["Client / Frontend"] -->|"HTTPS · JSON"| A["Express 5 API"]
    A -->|"Mongoose ODM"| D[("MongoDB Atlas")]
    A -->|"HttpOnly cookies"| C
```

1. Express parses JSON, URL-encoded bodies, and cookies, then applies CORS with credentials.
2. Public routes (`/users/health`, `/users/loginUser`, `/users/registerUser`, `/url/redirect/:shortId`) run directly.
3. Protected routes pass through `verifyUser`, which verifies a Bearer token or the `accessToken` cookie and attaches the user to the request.
4. Controllers validate input, query or update MongoDB through Mongoose, and return an `ApiResponse`.
5. Thrown `ApiError`s are converted by the central error handler into the standard error envelope. Internal 5xx messages are masked.

### Authentication flow

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as API
    participant D as MongoDB

    C->>A: POST /users/loginUser
    A->>D: Find user by email or username
    D-->>A: User document
    A->>A: bcrypt.compare(password, hash)
    A->>A: Sign access (1d) + refresh (7d) JWTs
    A->>D: Save refresh token on the user
    A-->>C: 200 · Set-Cookie: accessToken, refreshToken
    C->>A: GET /url/getUserURLs (cookie or Bearer)
    A->>A: Verify access token
    A-->>C: 200 · JSON payload
```

- The **access token** identifies the user and expires quickly.
- The **refresh token** is stored on the user document. Every refresh issues a new token with a unique `jti`, saves it, and rejects the previous one — so a replayed refresh token fails.
- Logout clears the refresh token in the database and expires both cookies.

### Short link creation

```mermaid
flowchart TD
    A["POST /url/generateShortId"] --> B{"URL supplied?"}
    B -- no --> E1["400 · URL is required"]
    B -- yes --> C["normalizeURL<br/>adds https:// · allows http/https only"]
    C --> D{"Link already exists<br/>for this user?"}
    D -- yes --> R["200 · alreadyExists: true"]
    D -- no --> F["nanoid(8)"]
    F --> G{"shortId collision?"}
    G -- "yes · retry (max 3)" --> F
    G -- no --> H["200 · shortUrl + alreadyExists: false"]
```

`normalizeURL` trims the input, adds `https://` when no scheme is present, parses it with the WHATWG `URL` class, and rejects anything that is not `http:` or `https:`.

### Redirects and analytics

```mermaid
flowchart LR
    R["GET /url/redirect/:shortId"] --> U["findOneAndUpdate<br/>$inc visitCount<br/>$push visitHistory (max 50)"]
    U --> F{"Document found?"}
    F -- no --> N["404 · URL not found"]
    F -- yes --> L["302 · Location: redirectURL"]
```

The redirect and the counter update happen in a single atomic database operation, so concurrent clicks do not lose visits. `visitHistory` is capped with `$slice: -50` to keep documents small.

---

## Tech stack

| Layer | Technology | Why |
|---|---|---|
| Runtime | **Node.js 22 / 24 / 26** | ES modules, native `crypto.randomUUID()` |
| Framework | **Express 5** | Async-safe routing, middleware pipeline |
| Database | **MongoDB Atlas** + **Mongoose 9** | Flexible documents, atomic updates, unique indexes |
| Auth | **jsonwebtoken 9** + **bcrypt 6** | Stateless access tokens, slow password hashing |
| IDs | **nanoid 6** | URL-safe, collision-resistant short IDs |
| HTTP utilities | **cors**, **cookie-parser**, **dotenv** | Credentialed CORS, cookie parsing, env config |
| Dev tooling | **nodemon**, **jsconfig** (`checkJs: false`) | Auto-restart, editor IntelliSense |
| Deployment | **Render Blueprint**, Node version pins | One-click deploy with health checks |

> Node 20, 23 and 25 are **not** supported: `nanoid@6` requires `^22 || ^24 || >=26`, and `mongoose@9` requires Node `>=20.19.0`.

---

## Load testing

A **Postman performance run** drove the deployed API for two minutes with one virtual user repeating the complete journey: register → login → profile → create link → redirect → list links → analytics → delete → logout → health.

| Metric | Result |
|---|---|
| Virtual users · duration | 1 · 2 minutes (fixed profile) |
| Total requests | **108** (≈11 full journeys) |
| Throughput | 0.89 req/s |
| Average response time | **913 ms** |
| P90 · P95 · P99 | 1,557 ms · 1,662 ms · 1,872 ms |
| Error rate · failure rate | **0.00% · 0.00%** |
| Peak CPU · memory | 51.1% · 94.0% |

![Postman load test summary — 108 requests, 0.89 requests per second, 913 ms average response time, zero errors and zero failures](docs/assets/load-test.png)

*Postman run #37 against the Render deployment: 10 endpoints, 108 requests, no errors.*

Every endpoint responded successfully for the whole run. `POST /users/loginUser` is the slowest step at **1,724 ms** (bcrypt comparison plus network time to the free Render instance), while `GET /users/health` is the fastest at **363 ms**. The remaining endpoints — register, profile, link creation, redirect, listing, analytics, delete and logout — average between **681 ms and 1,068 ms**.

> This is a **stability check at one concurrent user**, not a capacity benchmark. Timings include the round trip to Render's free tier, including cold starts; multiple simultaneous users would need a larger instance and a dedicated multi-user scenario.

---

## API routes

Base URL: `http://localhost:8000` locally, or `https://linkvault-yerp.onrender.com` for the deployed API. API responses are JSON; the redirect returns `302` with a `Location` header and no body.

### Users

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/users/health` | Public | Liveness probe |
| `POST` | `/users/registerUser` | Public | Create an account and start a session |
| `POST` | `/users/loginUser` | Public | Log in with email **or** username |
| `GET` | `/users/getUser` | Access token | Current user profile |
| `POST` | `/users/refreshToken` | Refresh cookie | Rotate the access/refresh pair |
| `POST` | `/users/logoutUser` | Access token | Revoke the refresh token and clear cookies |

### URLs

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/url/generateShortId` | Access token | Shorten a URL (idempotent per user) |
| `GET` | `/url/getUserURLs?page=1&limit=20` | Access token | Paginated list of the user's links |
| `GET` | `/url/redirect/:shortId` | Public | `302` redirect with click tracking |
| `GET` | `/url/analytics/:shortId` | Access token | Visit count and history |
| `DELETE` | `/url/delete/:shortId` | Access token | Delete a link the user owns |

**Access token** can be sent either as the `accessToken` cookie or as `Authorization: Bearer <token>`.

### Response format

**Success**

```json
{
  "statusCode": 200,
  "success": true,
  "message": "URLs fetched successfully",
  "data": {}
}
```

**Error**

```json
{
  "success": false,
  "message": "URL not found",
  "errors": []
}
```

Full request/response reference: **[docs/API.md](docs/API.md)**.

---

## Project structure

```
LinkVault/
├── controllers/
│   ├── user.controller.js      # register, login, refresh, logout, current user, health
│   └── url.controller.js       # create, list, redirect, analytics, delete
├── middleware/
│   └── auth.middleware.js      # Bearer/cookie verification, attaches req.user
├── models/
│   ├── user.model.js           # schema, bcrypt hook, JWT generators
│   └── url.model.js            # schema + indexes
├── routes/
│   ├── user.router.js          # /users
│   └── url.router.js           # /url
├── utils/
│   ├── ApiError.js             # operational error with status code
│   ├── ApiResponse.js          # success envelope
│   ├── createShortURL.js       # nanoid + collision retry
│   ├── mailValidate.js         # email normalisation and validation
│   └── normalizeURL.js         # scheme allowlist and URL normalisation
├── docs/
│   ├── API.md                  # endpoint reference
│   ├── DEPLOYMENT.md           # host configuration and go-live checklist
│   └── assets/
│       └── load-test.png       # Postman single-user load test report
├── dbConnection.js             # Mongoose connection
├── index.js                    # app wiring, CORS, error handling, boot
├── render.yaml                 # Render Blueprint
├── .env.example                # environment variable reference
├── .nvmrc / .node-version      # Node 24 pin
└── package.json
```

---

## Quick start

### Prerequisites

- **Node.js 22 or 24** (26 also works)
- **MongoDB** — [Atlas](https://www.mongodb.com/atlas) free tier, or a local instance
- npm

### 1. Clone and install

```bash
git clone https://github.com/AmanMehta22/LinkVault.git
cd LinkVault
npm ci
```

### 2. Configure the environment

```bash
cp .env.example .env
```

Edit `.env` with your database URI and secrets:

```env
NODE_ENV=development
PORT=8000

MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/userURL?retryWrites=true&w=majority

ACCESS_TOKEN_SECRET=<48-byte-random-hex>
ACCESS_TOKEN_EXPIRY=1d
REFRESH_TOKEN_SECRET=<different-48-byte-random-hex>
REFRESH_TOKEN_EXPIRY=7d

CORS_ORIGIN=http://localhost:5173
BASE_URL=http://localhost:8000
```

Generate the two secrets:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

### 3. Run

```bash
npm run dev     # nodemon, restarts on change
# or
npm start
```

Expected startup output:

```
DB connected successfully
Server is running on PORT : 8000
```

### 4. Verify

```bash
curl http://localhost:8000/users/health
# {"statusCode":200,"success":true,"message":"Success","data":"Server is running"}
```

### Environment variables

| Variable | Required | Default | Notes |
|---|---|---|---|
| `MONGODB_URI` | ✅ | — | Include the database name, e.g. `/userURL` |
| `ACCESS_TOKEN_SECRET` | ✅ | — | Random 48-byte hex value |
| `REFRESH_TOKEN_SECRET` | ✅ | — | A **different** random 48-byte hex value |
| `ACCESS_TOKEN_EXPIRY` | Recommended | no expiry | `1d` in the example config |
| `REFRESH_TOKEN_EXPIRY` | Recommended | no expiry | `7d` in the example config |
| `CORS_ORIGIN` | For browsers | — | Exact frontend origin, no trailing slash |
| `BASE_URL` | Recommended | request host | Public API origin used to build `shortUrl` |
| `PORT` | No | `8000` | Hosts usually inject this; never set it there |
| `NODE_ENV` | No | — | `production` enables `Secure` cookies |

---

## API walkthrough

> On Windows PowerShell, use `curl.exe` — the bare `curl` alias maps to `Invoke-WebRequest`, which does not accept these flags.

```bash
# Local
API=http://localhost:8000
# Deployed
# API=https://linkvault-yerp.onrender.com

# 1. Register — saves the auth cookies
curl -i -c cookies.txt -X POST "$API/users/registerUser" \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Ada Lovelace","username":"ada","email":"ada@example.com","password":"correct-horse-battery"}'

# 2. Create a short link
curl -s -b cookies.txt -X POST "$API/url/generateShortId" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com/docs"}'

# 3. Follow it (no cookies needed)
curl -i "$API/url/redirect/V1StGXR8"

# 4. Read analytics
curl -s -b cookies.txt "$API/url/analytics/V1StGXR8"

# 5. Refresh the session, then log out
curl -i -b cookies.txt -c cookies.txt -X POST "$API/users/refreshToken"
curl -i -b cookies.txt -X POST "$API/users/logoutUser"
```

The create response contains the link and its public URL:

```json
{
  "statusCode": 200,
  "success": true,
  "message": "URL Shortened Successfully",
  "data": {
    "shortId": "V1StGXR8",
    "redirectURL": "https://example.com/docs",
    "shortUrl": "http://localhost:8000/url/redirect/V1StGXR8",
    "alreadyExists": false,
    "visitCount": 0,
    "visitHistory": []
  }
}
```

---

## Deployment

The API is live at **[linkvault-yerp.onrender.com](https://linkvault-yerp.onrender.com/users/health)**.

The repository includes a **Render Blueprint** (`render.yaml`):

| Setting | Value |
|---|---|
| Runtime | Node **24** |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check | `/users/health` |
| Port | Injected by the platform — do not set `PORT` |

Set every secret in the hosting dashboard; `.env` is gitignored and never deployed.
`BASE_URL` must be the deployed API origin so generated links do not point at localhost.

Step-by-step instructions for Render, Railway, Fly.io and a VPS — plus the post-deploy checklist and troubleshooting table — are in **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.

> **Cookie note:** tokens are `SameSite=Lax`, so the frontend and API must be on the same site (for example `app.example.com` and `api.example.com`) or the API must be proxied through the frontend origin. A `*.vercel.app` frontend calling a `*.onrender.com` API will not receive cookies.

---

## Security

**Implemented**

- bcrypt hashing (cost 10) with a `pre("save")` hook; password and refresh token are excluded from serialised responses.
- Short-lived access tokens and rotating refresh tokens; refresh tokens are compared against the stored value, so reuse is rejected.
- `HttpOnly` cookies, `Secure` in production, `SameSite=Lax`; tokens are never returned in JSON.
- Owner-scoped queries for list, analytics and delete (`createdBy` filter).
- Redirect allowlist: only `http` and `https` schemes.
- Unique indexes on `username`, `email`, `shortId`, and `(createdBy, redirectURL)`.
- Central error handler that masks 5xx details.
- Secrets read from environment variables; `.env` is ignored by git.

**Before exposing to public traffic**

- [ ] Rate limiting on `/users/loginUser`, `/users/registerUser` and `/url/generateShortId`
- [ ] `helmet` and other security headers
- [ ] `app.set("trust proxy", 1)` behind Render/Nginx
- [ ] Structured request logging and alerting
- [ ] Account lockout or CAPTCHA after repeated failed logins
- [ ] Hash refresh tokens at rest
- [ ] Automated tests in CI

---

## Roadmap

- [ ] Rate limiting and security headers
- [ ] Request validation with a schema library (zod/joi)
- [ ] Automated integration tests and GitHub Actions CI
- [ ] Dockerfile and Compose setup
- [ ] Custom aliases and link expiration
- [ ] Richer analytics (referrer, device, country)
- [ ] QR code generation
- [ ] Companion frontend dashboard

---

## Contributing

1. Fork the repository and create a branch: `git checkout -b feature/my-change`.
2. Install dependencies with `npm ci` and copy `.env.example` to `.env`.
3. Keep the existing layering (`routes → controllers → models`) and the `ApiResponse` / `ApiError` contract.
4. Do not commit `.env` or real credentials.
5. Open a pull request describing the change and how you tested it.

---

## License

Released under the **ISC License**. See `package.json` for details.

<div align="center">

If this project is useful to you, consider giving it a star.

</div>
