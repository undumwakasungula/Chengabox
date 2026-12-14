# Quick start

## Requirements

- Node.js 22 or newer
- npm

Chenga has no hosted-service or database setup requirements. Its SQLite database is created locally at `data/sandbox.db`.

## Install and start

From the project directory:

```bash
npm install
npm run dev
```

On the first start, the server prints an API key beginning with `sk_test_`. Save it: Chenga stores only its hash and will not print it again. The key authenticates all `/v1` routes.

Open the dashboard at <http://127.0.0.1:3000>. It includes payment controls, webhook attempts, and local settings.

## Make a payment

Set `CHENGA_API_KEY` to the key printed by the server, then run:

```bash
curl -X POST http://127.0.0.1:3000/v1/payments \
  -H "Authorization: Bearer $CHENGA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"amount":5000,"currency":"MWK","phone":"0991230000","network":"airtel","reference":"order-1001"}'
```

PowerShell:

```powershell
$headers = @{
  Authorization = "Bearer YOUR_SK_TEST_KEY"
}
$body = @{
  amount = 5000
  currency = "MWK"
  phone = "0991230000"
  network = "airtel"
  reference = "order-1001"
} | ConvertTo-Json -Compress

Invoke-RestMethod -Method Post `
  -Uri "http://127.0.0.1:3000/v1/payments" `
  -Headers $headers `
  -ContentType "application/json" `
  -Body $body
```

The create response starts in `pending`. Retrieve it with `GET /v1/payments/{id}` after the configured delay to see the scenario outcome. See [magic inputs](magic-inputs.md).

## Run checks

```bash
npm run build
npm test
```
