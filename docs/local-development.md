# Local development

## Run without Docker

```bash
npm install
npm run dev
```

The server binds to `127.0.0.1:3000`. Data is stored in `data/sandbox.db`, which is ignored by Git. The local dashboard is served at `/`.

Run the TypeScript build and tests with:

```bash
npm run build
npm test
```

Useful environment variables:

| Variable | Default | Purpose |
|---|---:|---|
| `PORT` | `3000` | Local HTTP port |
| `SANDBOX_DELAY_MS` | `3000` | Delay before automatic payment outcomes |
| `DATABASE_PATH` | `./data/sandbox.db` | SQLite database path |
| `WEBHOOK_DEFAULT_URL` | unset | Local callback used when a payment has no `callback_url` |

## Run with Docker Compose

```bash
docker compose up --build
```

Compose serves the app on `127.0.0.1:3000` and persists the SQLite database in the `chenga-data` volume. Use `docker compose down` to stop it; the named volume remains.

## Fake data and offline limits

All payment and test-data values are synthetic. Chenga does not connect to real payment networks. Webhook delivery is limited to loopback addresses, so run your callback receiver on the same host.
