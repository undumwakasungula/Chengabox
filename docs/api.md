# API reference

Base URL: `http://127.0.0.1:3000`

All `/v1` endpoints require:

```text
Authorization: Bearer sk_test_...
```

Responses use a consistent envelope:

```json
{ "status": "success", "sandbox": true, "data": {} }
```

Errors use:

```json
{
  "status": "error",
  "sandbox": true,
  "code": "invalid_phone",
  "message": "Phone number is not a valid Malawian number."
}
```

## Payments

### `POST /v1/payments`

Create a fake payment. Required JSON fields:

| Field | Rules |
|---|---|
| `amount` | Positive integer, in MWK |
| `currency` | Must be `MWK` |
| `phone` | `09xxxxxxxx`, `08xxxxxxxx`, or `+2659xxxxxxxx` |
| `network` | `airtel` or `tnm` |
| `reference` | Non-empty string |
| `callback_url` | Optional URL; webhook delivery only allows localhost targets |

Example:

```json
{
  "amount": 5000,
  "currency": "MWK",
  "phone": "0991230000",
  "network": "airtel",
  "reference": "order-1001"
}
```

The response contains a `data.id` such as `pay_...` and an initial `state` of `pending`.

### `GET /v1/payments/{id}`

Get the current state and payment details. An unknown ID returns `not_found`.

### `GET /v1/payments?limit=20&offset=0`

List newest payments first. `limit` is 1-100; `offset` is zero or greater.

### `POST /v1/payments/{id}/resolve`

Resolve a pending payment manually:

```json
{ "state": "success" }
```

Allowed states are `success`, `failed`, and `cancelled`. For a failed payment, optional `failure_code` can be supplied. Only pending payments can be resolved.

## Webhooks

- `GET /v1/webhooks/deliveries?limit=50&offset=0` lists delivery attempts.
- `POST /v1/webhooks/deliveries/{id}/replay` sends the stored event again.

Both require the API key. See [webhook signing and delivery](webhooks.md).

## Test data

- `GET /v1/testdata/people?count=10&seed=42`
- `GET /v1/testdata/phones?network=airtel&count=10&seed=42`
- `GET /v1/testdata/locations`

Test-data endpoints also require the API key. Counts are 1-100. See [test data](test-data.md).

## Error codes

Common codes include `unauthorized`, `missing_field`, `invalid_amount`, `invalid_phone`, `invalid_callback_url`, `invalid_query`, `invalid_state`, `not_found`, and `invalid_content_type`. Failed payment outcomes are returned as payment states and `failure_code` values such as `insufficient_funds` or `payment_expired`.
