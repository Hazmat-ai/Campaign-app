# campaignOS development context

The production application is a Node 24 Express server with a static browser client and SQLite persistence. Read README.md, docs/security.md, and docs/deployment.md before changing boundaries. The old single-file browser prototype is retired.

- Keep Gemini credentials on the server. Never add a key-entry gate to the browser.
- Every campaign route must enforce user ownership and every mutation must enforce Origin + CSRF verification.
- Validate model responses and imports using server/schema.js before saving them.
- Update the generated OpenAPI contract with `npm run api:generate` after schema or route changes.
- Preserve version checks on updates and deletions.
- Do not add fake analytics or fabricated customer content to production screens.
- Test security and state transitions at the API boundary; test real user flows in the browser at desktop and mobile widths.
- Test fixtures and injected providers belong under tests/ and must not be imported into server/index.js.
- This application supports one process with a persistent local database. Do not imply serverless or horizontal-scale compatibility without changing the architecture.
- Run formatting, syntax checks, API tests, browser tests, and dependency audit before release. Document checks that could not actually run.
