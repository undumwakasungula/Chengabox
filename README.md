# Chenga

Chenga is a local Malawi payment sandbox. It runs offline and uses only fake payment data.

## Install from npm

Requires Node.js 22 or later. Install the command globally, then run it from
the directory where you want the local sandbox database to be stored:

```bash
npm install --global chenga
chenga
```

Create a payment by choosing a scenario explicitly:

```bash
curl -X POST http://127.0.0.1:3000/v1/payments \
  -H "Authorization: Bearer sk_test_replace_with_your_key" \
  -H "Content-Type: application/json" \
  -d '{"amount":5000,"currency":"MWK","phone":"0991234567","network":"airtel","reference":"order-1001","sandbox":{"scenario":"wrong_pin"}}'
```

The scenario can also be selected with the `X-Chenga-Scenario` header. The
scenario catalogue is available at `GET /v1/scenarios`, and the dashboard has a
scenario list and a test-payment form. The existing phone-ending and MWK 13
rules remain available; matching wallets take precedence over phone endings.
See [docs/scenarios.md](docs/scenarios.md) for all outcomes and examples.
Set `SANDBOX_LATE_WEBHOOK_DELAY_MS` to change the delay for the `late_webhook`
scenario (default `30000` milliseconds).
Use `chenga.config.json` to add ordered payment rules and optional chaos
settings. Environment variables can configure random failures and delay jitter.
See [docs/rules-and-chaos.md](docs/rules-and-chaos.md) for the settings and
precedence.

Create fake wallets to test insufficient balances and cumulative daily limits.
See [docs/wallets.md](docs/wallets.md) for wallet endpoints and payment behavior.

To run it without a global installation:

```bash
npx chenga
```

On first start, the server prints one API key. Keep that key for local requests.
The server listens on `127.0.0.1:3000` by default. The database is stored at
`./data/sandbox.db` relative to the directory where you run the command.

If you lose the API key, run `chenga reset-api-key` from that same directory.
It prints a replacement key without deleting sandbox data; the old key stops
working immediately. If you set `DATABASE_PATH`, use the same value when
resetting the key.

## Install from npm

Requires Node.js 22 or later. Install the command globally, then run it from
the directory where you want the local sandbox database to be stored:

```bash
npm install --global chenga
chenga
```

The server listens on `127.0.0.1:3000` by default. On first start, it prints
one API key. The database is stored at `./data/sandbox.db` relative to the
directory where you run the command.

If you lose the API key, run `chenga reset-api-key` from that same directory.
It prints a replacement key without deleting sandbox data; the old key stops
working immediately. If you set `DATABASE_PATH`, use the same value when
resetting the key.

## Documentation

Start at [docs/index.md](docs/index.md) for the API reference, local setup,
webhook verification, payment scenarios, fake test data, and examples in
JavaScript, Python, and PHP.

## Webhook testing

Set `WEBHOOK_DEFAULT_URL` before starting the server, or pass `callback_url` when
creating a payment. For example, a local receiver can listen at
`http://localhost:3001/webhook`. The sandbox signs the exact JSON request body
with HMAC-SHA256 and sends the hex digest in `X-Sandbox-Signature`. Failed
deliveries are retried up to three total attempts and can be replayed from the
dashboard or the authenticated `/v1/webhooks/deliveries/:id/replay` endpoint.

For offline safety, webhook destinations are restricted to `localhost`,
`127.0.0.1` and `::1`; redirects to other hosts are not followed.

## Test data

The authenticated `/v1/testdata/people` and `/v1/testdata/phones` endpoints
accept `count` and `seed` query parameters. Reusing the same seed produces the
same output. `/v1/testdata/locations` returns Malawi's three regions and 28
districts. Names are synthetic, every generated person has a `FAKE-NID` value,
and every generated phone is marked `fake: true`. Phone values are fabricated
for sandbox use only; do not use them to contact anyone.

For example:

```text
GET /v1/testdata/people?count=10&seed=42
GET /v1/testdata/phones?network=airtel&count=10&seed=42
GET /v1/testdata/locations
```

## Docker

```bash
docker compose up --build
```

The service is published on `127.0.0.1:3000`, and its SQLite database is kept
in the `chenga-data` named volume. Compose does not expose the dashboard or API
to other machines on the network.

## Contributing

These are steps for people who clone the repository:

```bash
npm install
npm run dev
npm run test
```
