# Webhooks

When a payment reaches `success`, `failed`, or `expired`, Chenga sends a JSON `POST` to the payment's `callback_url`, or to `WEBHOOK_DEFAULT_URL` if no callback URL was supplied. Set the environment variable before starting the server.

Webhook names are `payment.success`, `payment.failed`, and `payment.expired`. Every event body includes an event ID, `sandbox: true`, a UTC timestamp, and the payment data.

## Verify the signature

Chenga signs the exact UTF-8 request body using HMAC-SHA256 and the webhook secret shown on the local dashboard. The hex digest is sent in `X-Sandbox-Signature`. Verify the raw body before parsing or re-serializing JSON.

Node.js:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyWebhook(rawBody, signature, secret) {
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(signature ?? "", "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
```

Python:

```python
import hashlib
import hmac

def verify_webhook(raw_body: bytes, signature: str, secret: str) -> bool:
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)
```

PHP:

```php
function verifyWebhook(string $rawBody, string $signature, string $secret): bool
{
    $expected = hash_hmac('sha256', $rawBody, $secret);
    return hash_equals($expected, $signature);
}
```

## Retries and replay

Non-2xx responses and connection failures are retried up to three total attempts, with 2-second and 5-second waits between attempts. Each attempt is recorded with its response code or error.

Replay an event from the dashboard or call:

```text
POST /v1/webhooks/deliveries/{delivery_id}/replay
```

The endpoint uses the stored payload and creates a new logged attempt.

## Local-only delivery

To keep the sandbox offline and prevent arbitrary network access, webhook callbacks are restricted to `localhost`, `127.0.0.1`, and `::1`. Redirects are not followed. A receiver must be listening locally; non-local targets are recorded as failed attempts.
