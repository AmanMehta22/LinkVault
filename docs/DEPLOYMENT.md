# Deployment Guide

How to deploy the URL Shortener API and verify it after go-live.

- [Requirements](#requirements)
- [Host configuration](#host-configuration)
- [Environment variables](#environment-variables)
- [Deploy on Render](#deploy-on-render)
- [Other platforms](#other-platforms)
- [Push the code](#push-the-code)
- [Post-deploy smoke test](#post-deploy-smoke-test)
- [Troubleshooting](#troubleshooting)
- [Go-live checklist](#go-live-checklist)

---

## Requirements

| Requirement | Notes |
|---|---|
| Node.js **22 or 24** | 26 works too; 20, 23 and 25 do not (`nanoid@6` engines) |
| MongoDB Atlas cluster | The connection string must include a database name, e.g. `/userURL` |
| Atlas network access | Allow your host. Dynamic-IP platforms need `0.0.0.0/0` |
| HTTPS | Required for `Secure` cookies in production |

The app is a long-running Node process. It is **not** compatible with Vercel or Netlify Functions as-is: `index.js` calls `app.listen` and keeps a persistent Mongoose connection.

---

## Host configuration

| Setting | Value |
|---|---|
| Runtime | Node **24** |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check path | `/users/health` |
| Port | Provided by the platform — do not set `PORT` |

The repository ships with:

| File | Purpose |
|---|---|
| `render.yaml` | Render Blueprint with build, start, health check and env declarations |
| `.nvmrc`, `.node-version` | Pin Node 24 for platforms that read them |
| `.env.example` | Local variable reference |

`.env` is gitignored and is **not** deployed. Set every value in the host dashboard.

---

## Environment variables

```env
NODE_ENV=production

MONGODB_URI=mongodb+srv://<db-user>:<db-password>@<cluster>.mongodb.net/userURL?retryWrites=true&w=majority

ACCESS_TOKEN_SECRET=<48-byte-random-hex>
ACCESS_TOKEN_EXPIRY=1d
REFRESH_TOKEN_SECRET=<different-48-byte-random-hex>
REFRESH_TOKEN_EXPIRY=7d

CORS_ORIGIN=https://<frontend-origin>
BASE_URL=https://<backend-origin>
```

Rules:

- `CORS_ORIGIN` is an exact origin: scheme + host, **no trailing slash**, no path.
- `BASE_URL` is the public API origin; generated `shortUrl` values use it.
- Use a **different** value for `ACCESS_TOKEN_SECRET` and `REFRESH_TOKEN_SECRET`.
- Never commit `.env` or paste secrets into `render.yaml`.

`BASE_URL` and `CORS_ORIGIN` depend on the URLs the platform assigns, so they are usually set after the first deploy and followed by a redeploy.

---

## Deploy on Render

### Option A — Blueprint

1. Push the repository to GitHub.
2. Render Dashboard → **New +** → **Blueprint** → select the repository → **Apply**.
3. Render prompts for the variables marked `sync: false` in `render.yaml`:
   - `MONGODB_URI`
   - `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`
   - `CORS_ORIGIN`, `BASE_URL` (a placeholder is fine for the first deploy)
4. Wait for the logs to show:

   ```
   DB connected successfully
   Server is running on PORT : <port>
   ```

5. Copy the service URL, set `BASE_URL` to it, fix `CORS_ORIGIN`, then **Manual Deploy → Deploy latest commit**.

### Option B — Manual web service

1. **New +** → **Web Service** → connect the repository.
2. Runtime **Node**; Build `npm ci`; Start `npm start`.
3. Add every variable from [Environment variables](#environment-variables).
4. **Settings → Health Checks** → path `/users/health`.
5. Deploy, then finalise `BASE_URL` and `CORS_ORIGIN`.

> Render free instances sleep after inactivity. The first request can take 30–60 seconds; a health check may time out until the instance wakes.

---

## Other platforms

### Railway

1. New Project → Deploy from GitHub.
2. Add the variables under **Variables**.
3. Node 24 is read from `.nvmrc`, or set `NIXPACKS_NODE_VERSION=24`.
4. Generate a domain → use it as `BASE_URL` → redeploy.

### Fly.io

```bash
fly launch
fly secrets set \
  NODE_ENV=production \
  MONGODB_URI="mongodb+srv://..." \
  ACCESS_TOKEN_SECRET="..." \
  REFRESH_TOKEN_SECRET="..." \
  ACCESS_TOKEN_EXPIRY=1d \
  REFRESH_TOKEN_EXPIRY=7d \
  CORS_ORIGIN="https://<frontend>" \
  BASE_URL="https://<app>.fly.dev"
fly deploy
```

### VPS (systemd + Nginx/Caddy)

- Install Node 24 and run `npm ci` in the app directory.
- Provide variables through systemd `EnvironmentFile=` or `Environment=` lines.
- Run `npm start` with `Restart=always`.
- Terminate TLS with Nginx/Caddy and set `BASE_URL` to the public HTTPS origin.

---

## Push the code

From the project root:

```bash
git add .
git commit -m "Initial backend"
git branch -M main
git remote add origin <repository-url>
git push -u origin main
```

Before pushing, confirm secrets are not staged:

```bash
git status --short
```

`.env` must not appear. `.env.example`, `package-lock.json`, `render.yaml`, `.nvmrc` and `.node-version` should.

---

## Post-deploy smoke test

Run these against the deployed origin. The examples use bash syntax.

> **Windows PowerShell:** call `curl.exe` (the `curl` alias maps to `Invoke-WebRequest`), assign the variable with `$API = "https://..."`, and use a backtick (`` ` ``) for line continuation.

Set the base URL:

```bash
API=https://<your-backend-domain>
```

### 1. Health

```bash
curl -i "$API/users/health"
```

Expect `200` and `"data":"Server is running"`.

### 2. Register a test user

Use a username and email that do not exist yet (append a timestamp if you rerun the test).

```bash
curl -i -c cookies.txt -X POST "$API/users/registerUser" \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Deploy Test","username":"deploytest1","email":"deploytest1@example.com","password":"supersecret123"}'
```

Expect `201`, plus `Set-Cookie` for `accessToken` and `refreshToken`.

### 3. Create a link

```bash
curl -s -b cookies.txt -X POST "$API/url/generateShortId" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com/smoke-test"}'
```

Expect `200` and a `shortUrl` that starts with `$API` — not `localhost`. If it starts with localhost, `BASE_URL` is wrong.

### 4. Follow the redirect

Replace `<shortId>` with the value from step 3.

```bash
curl -i "$API/url/redirect/<shortId>"
```

Expect `302` with `Location: https://example.com/smoke-test`.

### 5. Analytics

```bash
curl -s -b cookies.txt "$API/url/analytics/<shortId>"
```

Expect `visitCount >= 1` and a non-empty `visitHistory`.

### 6. List links

```bash
curl -s -b cookies.txt "$API/url/getUserURLs?page=1&limit=10"
```

Expect `total >= 1` and `urls` containing the created link.

### 7. Delete and confirm

```bash
curl -i -b cookies.txt -X DELETE "$API/url/delete/<shortId>"
curl -i "$API/url/redirect/<shortId>"
```

Expect `200`, then `404`.

### 8. Refresh, current user, logout

```bash
curl -i -b cookies.txt -c cookies.txt -X POST "$API/users/refreshToken"
curl -i -b cookies.txt "$API/users/getUser"
curl -i -b cookies.txt -c cookies.txt -X POST "$API/users/logoutUser"
curl -i -b cookies.txt "$API/users/getUser"
```

Expect `200`, `200`, `200`, then `401`.

### Expected results

| Check | Expected |
|---|---|
| Health | `200`, `Server is running` |
| Register | `201`, auth cookies set |
| Create link | `200`, `shortUrl` on the deployed origin |
| Redirect | `302`, correct `Location` |
| Analytics | `visitCount >= 1` |
| List | Link present, pagination fields correct |
| Delete | `200`, then redirect `404` |
| Refresh | `200`, cookies rotated |
| Current user | `200` |
| Post-logout access | `401` |

### Browser and CORS check

Once a frontend is deployed:

```bash
curl -i -X OPTIONS "$API/users/loginUser" \
  -H "Origin: https://<frontend>" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type"
```

Expect `access-control-allow-origin: https://<frontend>` and `access-control-allow-credentials: true`.

Then log in from the browser and inspect DevTools → Application → Cookies: `accessToken` and `refreshToken` must be **HttpOnly**, **Secure** and **SameSite=Lax**.

> Tokens are `SameSite=Lax`. A frontend on a different site (for example `*.vercel.app` calling `*.onrender.com`) will not receive cookies. Put both under one registrable domain (subdomains) or proxy the API through the frontend origin.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Health times out or returns `502` | Service still booting, crashed, or asleep | Read the deploy logs; confirm Node 24 and `npm start` |
| `DB connection failed` then exit | Atlas network access or wrong URI | Atlas → Network Access → allow the host (`0.0.0.0/0` for dynamic IPs); check the `/userURL` database name |
| Health OK, register returns `500` | Database user lacks permission, or wrong database | Check the Atlas user role and `MONGODB_URI` |
| `shortUrl` points at localhost | `BASE_URL` missing or wrong | Set `BASE_URL` to the deployed origin and redeploy |
| Browser CORS error on login | `CORS_ORIGIN` missing or not an exact origin | Set the exact origin, no trailing slash, redeploy |
| Login works but protected calls return `401` | Cookies are blocked (cross-site) or not `Secure` | Use same-site domains or a proxy; set `NODE_ENV=production` and HTTPS |
| Build fails during install | Unsupported Node version or native `bcrypt` build | Use Node 22/24 and a standard build image |
| Redirect returns `404` right after creation | Wrong `shortId`, or link was deleted | Re-read the `shortId` from the create response |

---

## Go-live checklist

- [ ] `BASE_URL` and `CORS_ORIGIN` match the final URLs; redeploy after changing them
- [ ] Atlas database `userURL` has `users` and `urls` collections
- [ ] Uptime monitor on `https://<backend>/users/health`
- [ ] Manual restart verified: the service reconnects to Atlas and passes health
- [ ] Log and error alerts configured
- [ ] Rate limiting, `helmet`, `trust proxy` and request logging added before public traffic (see the security section of the [README](../README.md#security))
