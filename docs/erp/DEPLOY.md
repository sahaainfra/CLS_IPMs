# CLS Infra ERP deployment

## Prepare the release

Use Node 24 and a dedicated service account. From the repository root run `npm ci --include=dev`, then `npm run build`. Keep the resulting `dist/` with the matching server and migrations. Keep secrets outside the repository, web root and build inputs.

## Configure the server

- Set `NODE_ENV` explicitly to `staging` or `production`. Leave `ERP_ENV` unset and set `ERP_DEMO_SEED=false`. Do not supply `DEMO_PASSWORD`. Development and test APIs bind only to 127.0.0.1.
- Set `PORT` (default 3000). Deployed modes listen on all IPv4 interfaces. Firewall the port so only the HTTPS reverse proxy can reach it. Set `APP_ORIGIN` to the public HTTPS origin with no path or query.
- Supply a persistent random 32-byte `AUTH_KEY` encoded as 64 hexadecimal characters. Set `AUTH_RELAY_URL` to the HTTPS delivery endpoint and provide `AUTH_RELAY_TOKEN` from the secret store.
- `TRUST_PROXY` defaults to false. Prefer the proxy's exact address or network. Use `loopback` for a local proxy or `1` for exactly one trusted hop (`true` also means one). The proxy must overwrite forwarded address and protocol headers. Verify client addresses before relying on sign-in limits.
- Persist `DATABASE_PATH` (default `data/cls.sqlite`) and the service's `data/files/` directory across releases. Restrict access to the service account. The database runs in WAL mode, so keep its `-wal` and `-shm` files with it and never copy the database file alone while the server runs. Backups use `OPS_BACKUP_ROOT` (default `data/backups/`). Set `OPS_BACKUP_TARGETS` to a JSON map of target names to separate absolute storage directories. `OPS_BACKUP_KEY_FILE` points to a private absolute file containing 32 raw bytes, mode 0600. Store a recovery copy separately.

## Start and restart

1. Back up the database and files before an upgrade. Stop the previous service cleanly with SIGTERM and wait for it to exit.
2. With the deployed environment and working directory, run `npm run migrate` and `npm run erp:db-check`. Stop on failure. Deployed modes do not migrate at startup.
3. Run `npm start` under a service supervisor. Use the same environment and working directory after each restart. Check `/api/v1/health`, the app root and one hashed asset through HTTPS. Keep JSON error logs on restricted storage and use the request ID for support.
4. Feature flags remain off in staging and production pending the approved go-live process in prompt 462. A healthy server does not imply a module is enabled.
