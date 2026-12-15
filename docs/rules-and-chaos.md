# Rules and chaos settings

Chenga can load `chenga.config.json` from the directory where it starts. The
file is optional. Unknown fields, invalid conditions, and invalid scenario
names stop startup with an error.

## Rules

Rules are checked in order. The first matching rule selects the scenario. A
rule's conditions are combined with AND; leave out conditions that do not
matter. Supported conditions are `network`, `amount_gt`, `amount_lt`,
`amount_eq`, `reference_starts_with`, `phone_starts_with`, and
`phone_ends_with`.

```json
{
  "rules": [
    {
      "when": { "network": "tnm", "amount_gt": 100000 },
      "then": "limit_exceeded"
    },
    {
      "when": { "reference_starts_with": "FAIL-" },
      "then": "failed"
    },
    {
      "when": { "phone_ends_with": "7777" },
      "then": "timeout"
    }
  ],
  "defaults": { "delay_ms": 3000 }
}
```

Rules do not override a scenario in the request body or the
`X-Chenga-Scenario` header. The MWK 13 rule also stays ahead of configured
rules. Otherwise, a matching rule is selected before chaos settings, wallet
behavior, and legacy phone endings.

## Chaos

Chaos is off by default. Set `failure_rate` to a number from `0` to `1` to make
automatic payment requests randomly use the `failed` scenario. Set
`delay_jitter_ms` to add a random delay of up to that many milliseconds to the
payment's configured delay. An integer `seed` makes these random choices
repeatable between runs with the same requests.

```json
{
  "failure_rate": 0.1,
  "delay_jitter_ms": 1000,
  "seed": 42
}
```

The `defaults.delay_ms` setting is used when a payment does not supply
`sandbox.delay_ms`. Explicit scenarios and scenarios selected by rules are
still affected by delay jitter.

## Environment variables

For settings that also appear in `chenga.config.json`, environment values take
precedence:

| Variable | Purpose | Default |
| --- | --- | --- |
| `SANDBOX_DELAY_MS` | Default payment delay in milliseconds | `3000` |
| `SANDBOX_FAILURE_RATE` | Probability of an automatic failure, from `0` to `1` | `0` |
| `SANDBOX_DELAY_JITTER_MS` | Maximum random extra delay in milliseconds | `0` |
| `SANDBOX_SEED` | Integer seed for repeatable chaos choices | unset |
| `SANDBOX_LATE_WEBHOOK_DELAY_MS` | Delay for the `late_webhook` scenario | `30000` |

For example:

```text
SANDBOX_FAILURE_RATE=0.1
SANDBOX_DELAY_JITTER_MS=1000
SANDBOX_SEED=42
```

Rules and defaults are only configured in `chenga.config.json`. Setting
`SANDBOX_FAILURE_RATE=0` disables random failures.
