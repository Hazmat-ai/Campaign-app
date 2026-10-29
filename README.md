# campaignOS

A private campaign planning workspace. Write a brief, generate a structured marketing plan, review the assumptions, and keep your decisions alongside the strategy.

## Demo

![Campaign workspace walkthrough](docs/assets/campaign-demo.gif)

[Watch or download the full video](docs/assets/campaign-demo.mp4).

The walkthrough shows creating a brief, reviewing strategy, adding review notes, and saving a campaign. Generation uses a sample response; no live Gemini call is shown.

## Run locally

Requires Node.js 24.13 or newer within the Node 24 release line.

```sh
npm ci
cp .env.example .env
```

Set `GEMINI_API_KEY` in `.env`. Without it, sign-in, library, import, review, and export work; generation is visibly disabled. Never put this key in frontend code.

Create an account with a password of at least 12 characters. In Bash, this prompts without echoing the password or putting it in shell history:

```sh
read -rsp 'Password: ' campaign_password
printf '%s' "$campaign_password" | npm run user:create -- you@example.com
unset campaign_password
npm start
```

Open http://localhost:3000. Accounts are provisioned by the operator. Running `user:create` again for the same address resets its password and revokes its sessions. There is no public registration or email-reset service.

## What works

- Server-side Gemini generation with a JSON Schema contract and independent runtime validation.
- Private accounts with hashed passwords and revocable, expiring cookie sessions.
- Durable SQLite campaign library, ownership enforcement, search, and pagination.
- Campaign title, review notes, and draft / ready / archived stages with version conflict detection.
- Reuse a brief; export/import a campaign plan as JSON; print the complete plan or save it as PDF using the browser print dialog.
- Responsive layout, keyboard tabs, visible focus, unsaved-change confirmation, reduced-motion support, loading and error states.
- API request limits, per-account daily generation quotas, origin and CSRF checks, strict security headers, and bounded requests.

There are no fabricated performance charts or sample campaigns in the production application. Test fixtures run only in the separate test server.

## Architecture

```text
public/              Static browser application; no runtime CDN or compilation
server/app.js        HTTP routes, auth, ownership checks, request controls
server/auth.js       Password and session-token hashing
server/schema.js     Shared source of API / provider validation contracts
server/provider.js   Gemini adapter with deadline and response validation
server/migration.sql Versioned initial relational schema and indexes
scripts/             Operator account provisioning and online backup
spec/openapi.json    Generated OpenAPI 3.1 API contract
```

The browser and API share one origin. Plans belong to a user. Sessions and quotas live in the same database. Inputs and generated plans are validated JSON documents; identity, ownership, review state, and versions are relational columns. This is a single-instance deployment with a persistent local disk, not a serverless or horizontally scaled setup.

## Verification

```sh
npm run check
npm run format:check
npm test
npx playwright install --with-deps chromium
npm run test:e2e
npm audit --omit=dev
```

API integration tests exercise authentication, cross-account access, CSRF, input/output validation, invalid imports, stale edits, provider failure, quotas, logout, and database persistence. Browser tests exercise generation, review, persistence after reload, search, export, deletion, hostile text rendering, and failure recovery at desktop and mobile widths. Provider responses are deterministic fixtures in tests; these tests do not verify a live Gemini account. CI also builds the production container.

See [deployment](docs/deployment.md), [security](docs/security.md), [design decisions](docs/design.md), and the [API contract](spec/openapi.json).

## Upgrading from the prototype

This replaces the two duplicate browser-only HTML applications. GitHub Pages cannot run the new backend. Move hosting to a Node server or use the provided Docker setup.

Campaigns in the old browser localStorage are not uploaded automatically. Export important campaigns as JSON from the old version before switching. The new Import JSON action accepts the previous expanded Gemini format when all required nested fields are present; incomplete early exports need conversion to the documented schema. The obsolete localStorage API credential is removed when the new app opens. If an API key was previously exposed on a shared device, rotate it in Google AI Studio.

Old campaigns are retained in browser storage so an upgrade does not erase them. The server retires the old service worker and caches; private API responses are never cached. Keep backups before changing or rolling back application versions.
