# Security model

Accounts are private and provisioned by the operator. There is no public signup, billing, team-sharing, SSO, MFA, or email delivery subsystem. Each campaign is private to its owner, including reads, exports through the client, changes, and deletions. Unknown and unauthorized campaign IDs return the same 404.

Passwords use salted scrypt; password reset revokes all sessions for that user. Random session credentials are hashed before storage, expire after eight hours, and are carried in HttpOnly, SameSite=Strict cookies. In production the cookie is Secure with a `__Host-` prefix. State-changing endpoints require the configured Origin and authenticated endpoints additionally require a session-bound CSRF header. Signing out deletes the session. Request bodies are bounded and sensitive API responses use `Cache-Control: no-store`.

SQL queries use bound parameters. Every imported or generated plan is checked against the same nested schema before persistence. User and model text is escaped before HTML rendering. The app loads only self-hosted scripts and styles under a restrictive CSP; no browser API key, runtime Babel, third-party analytics, or browser persistence of new campaign data is used.

Generation has a 60-second provider deadline, one concurrent request per account, and a persistent 20-attempt daily quota per user (UTC). HTTP request and sign-in rate limits are process-local and reset on restart; the single-instance deployment restriction is deliberate. For public, high-traffic exposure, add edge abuse controls and distributed limits before allowing open registration. Password resets are an operator responsibility.

Briefs are transmitted to Google's Gemini API. The UI discloses this before submission. Review the provider's current terms and data handling for your account before submitting confidential information. Model responses are untrusted draft strategy; budget estimates and KPIs are assumptions, not analytics or verified research. No tools, code execution, external retrieval, or privileged operations are granted to the model.

SQLite is not encrypted by this application. Use host/volume encryption, least-privilege filesystem permissions, encrypted off-host backups, and a secrets manager for production keys. Deleting a campaign removes the live record; retained backups follow your operator retention policy. Logs should have a retention limit too.

Security automation reduces risk but does not certify this application. Live deployment configuration, dependency supply chain, actual provider integration, backup recovery, and load behavior need environment-specific validation before launch.
