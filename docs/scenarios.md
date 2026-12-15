# Payment scenarios

Every request to create a payment initially returns `pending`. Unless noted
otherwise, the selected outcome is applied after `SANDBOX_DELAY_MS` (default
`3000` ms). Set `sandbox.delay_ms` in the request to override that delay for one
payment. The `late_webhook` delivery delay is set with
`SANDBOX_LATE_WEBHOOK_DELAY_MS` (default `30000` ms).

| Name | Description | Resulting state | Failure code | Affects webhooks |
|---|---|---|---|---|
| `success` | The payment succeeds. | `success` | — | Yes |
| `failed` | The payment fails for a generic reason. | `failed` | `payment_failed` | Yes |
| `pending_manual` | The payment stays pending until it is resolved manually. | `pending` | — | Yes, after resolution |
| `timeout` | The payment expires after its delay. | `expired` | `payment_expired` | Yes |
| `insufficient_funds` | The payment fails because the wallet has insufficient funds. | `failed` | `insufficient_funds` | Yes |
| `wrong_pin` | The payment fails because the PIN is incorrect. | `failed` | `wrong_pin` | Yes |
| `user_cancelled` | The user cancels the payment. | `failed` | `user_cancelled` | Yes |
| `limit_exceeded` | The payment exceeds a daily or per-transaction limit. | `failed` | `limit_exceeded` | Yes |
| `below_minimum` | The payment is below the provider's minimum amount. | `failed` | `below_minimum` | Yes |
| `above_maximum` | The payment is above the provider's maximum amount. | `failed` | `above_maximum` | Yes |
| `network_unavailable` | Payment creation returns a 503 network error. | Request error | `network_unavailable` | No |
| `server_error` | Payment creation returns a 500 server error. | Request error | `server_error` | No |
| `success_no_webhook` | The payment succeeds without sending a webhook. | `success` | — | No |
| `duplicate_webhook` | The payment succeeds and sends its webhook twice. | `success` | — | Yes, twice |
| `late_webhook` | The payment succeeds and sends its webhook after a configurable delay. | `success` | — | Yes, delayed |

Use the scenario in the payment request:

```bash
curl -X POST http://127.0.0.1:3000/v1/payments \
  -H "Authorization: Bearer $CHENGA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"amount":5000,"currency":"MWK","phone":"0991234567","network":"airtel","reference":"wrong-pin-test","sandbox":{"scenario":"wrong_pin","delay_ms":8000}}'
```

Or select one with a header:

```bash
curl -X POST http://127.0.0.1:3000/v1/payments \
  -H "Authorization: Bearer $CHENGA_API_KEY" \
  -H "X-Chenga-Scenario: timeout" \
  -H "Content-Type: application/json" \
  -d '{"amount":5000,"currency":"MWK","phone":"0991234567","network":"airtel","reference":"timeout-test"}'
```

Precedence is: `sandbox.scenario`, `X-Chenga-Scenario`, the amount-13
`insufficient_funds` rule, a matching wallet, legacy phone endings, then
`success`. Phone endings `0000` through `0005` retain their existing behavior
when no matching wallet or explicit selector is given. An invalid explicit name
returns HTTP 400 and lists the valid scenario names.
`network_unavailable` and `server_error` return HTTP 503 and 500 on the create
request and do not create a payment.

The authenticated `GET /v1/scenarios` endpoint returns the same scenario names,
descriptions, resulting states, failure codes, and webhook flags shown above.
The dashboard lists the same catalogue at `/scenarios.html`.
