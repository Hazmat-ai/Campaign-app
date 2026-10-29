# Deployment and operations

## Supported shape

One Node 24 process behind an HTTPS reverse proxy, using persistent local SQLite storage. The database, WAL, and shared-memory files must stay on the same local persistent volume. Do not deploy to GitHub Pages, ephemeral serverless functions, a shared network filesystem, or multiple replicas. Moving to multiple replicas requires a shared database, distributed request limits and generation locks, and a background job queue.

## Docker + HTTPS

1. Point your domain's DNS to the host. Open ports 80 and 443.
2. Copy `.env.example` to `.env`, add `DOMAIN=campaigns.example.com`, and set `GEMINI_API_KEY`. Keep `.env` readable only by the operator.
3. Run `docker compose up -d --build`. Caddy handles TLS. The app has no host-published port; only the proxy can reach it.
4. Create the first account through stdin:

```sh
read -rsp 'Password: ' campaign_password
printf '%s' "$campaign_password" | docker compose exec -T app node scripts/create-user.js you@example.com
unset campaign_password
```

`APP_ORIGIN` must exactly match the browser origin. Production refuses plain HTTP configuration. `TRUST_PROXY=1` is correct for the included proxy. A different host topology requires the exact trusted hop count; never expose the app port publicly with this setting.

The image runs as a non-root user. CI builds it; deployment, DNS, TLS, and real-provider behavior still require a staging smoke test in your environment. Before releasing to users, generate a campaign with your own Gemini key, reopen it after restarting the container, print it, sign out, and verify an account cannot see another account's campaign.

## Backups and restoration

The backup command uses SQLite's online backup API; copying just a live database file can miss WAL changes.

```sh
docker compose exec app node scripts/backup.js /app/data/backup.sqlite
docker compose cp app:/app/data/backup.sqlite ./campaignos-backup.sqlite
```

Move backups to encrypted off-host storage; remove the temporary in-volume copy after transfer. Automate backup frequency according to acceptable data loss and periodically practice restore. Backups include private briefs, password hashes, and sessions. Apply the same access controls as the live database.

To restore, stop the app, preserve the current data volume, replace the database with the verified backup, remove stale `-wal` and `-shm` sidecars while the app is stopped, restore ownership to the container's `node` user, then restart. Revoke restored sessions (`DELETE FROM sessions`) using an operator SQLite connection before reopening access. Never overwrite a running database. The initial migration is idempotent and records version 1; future changes must add forward migrations rather than edit existing applied migrations.

## Monitoring and rollback

- `GET /api/health` checks database readability; use an external uptime monitor.
- Logs contain request IDs, method, path, status, and duration. Generation failures log a generic event without brief contents, credentials, or provider messages.
- Watch 5xx counts, repeated 429s, disk space, backup age, memory and CPU use, and Google billing. Application quotas count failed provider attempts too; this bounds spend during provider problems.
- Review `npm audit` and runtime/image updates regularly. Pin deployed image digests in your release process and record the source commit.
- Stop the service before rollback. Take a backup and ensure the previous version understands the current schema. Never roll back to the browser-key prototype on the same public domain.

No real AI key, DNS, hosting account, or TLS certificate is included. No production deployment is performed merely by running tests.
