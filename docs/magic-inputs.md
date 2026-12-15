# Legacy payment magic inputs

These inputs are retained for existing tests and integrations. New integrations
can choose a scenario directly in the request; see [the scenario catalogue](scenarios.md).
An explicit body scenario or `X-Chenga-Scenario` header overrides these rules.
Without an explicit choice, every payment is initially returned as `pending`.
After `SANDBOX_DELAY_MS` (default `3000` ms), the sandbox applies the outcome.

## Phone endings

| Phone ends with | Payment result | Webhook behavior |
|---|---|---|
| `0000` | `success` | One `payment.success` event |
| `0001` | `failed` | One `payment.failed` event |
| `0002` | Remains `pending` until manually resolved | Event for the manually selected final state |
| `0003` | `expired`, failure code `payment_expired` | One `payment.expired` event |
| `0004` | `success` | The same `payment.success` event is delivered twice |
| `0005` | `success` | `payment.success` is delivered about 30 seconds after the state changes |
| Any other ending | `success` | One `payment.success` event |

## Amount rule

An amount of exactly `13` MWK fails with `failure_code: "insufficient_funds"` regardless of the phone ending. This rule takes precedence over phone-ending rules when no explicit scenario is given.

To resolve a pending payment through the API:

```bash
curl -X POST http://127.0.0.1:3000/v1/payments/PAYMENT_ID/resolve \
  -H "Authorization: Bearer $CHENGA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"state":"success"}'
```

The dashboard offers equivalent “Mark success” and “Mark failed” actions.
