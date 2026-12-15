# Test wallets

Wallets are fake local records keyed by phone and network. A phone/network pair
can have only one wallet. Wallet balances are integer MWK values.

## Create a wallet

```bash
curl -X POST http://127.0.0.1:3000/v1/wallets \
  -H "Authorization: Bearer $CHENGA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone":"0991234567","network":"airtel","balance":20000,"daily_limit":12000,"pin_attempts_remaining":3}'
```

The response contains the wallet ID, balance, optional limits, daily spending so
far, and `"fake": true`.
The optional `daily_limit` is cumulative MWK spending per UTC calendar day.
`pin_attempts_remaining` is stored for test setup and can be changed, but does
not currently change payment outcomes.

## Wallet-backed payment outcomes

When a matching phone and network have a wallet and no explicit scenario was
chosen, Chenga selects the outcome in this order:

1. Amount exactly `13` MWK fails with `insufficient_funds`, preserving the
   existing magic rule.
2. Amount greater than the wallet balance fails with `insufficient_funds`.
3. Amount that would exceed the wallet's cumulative daily limit fails with
   `limit_exceeded`.
4. Otherwise, the payment uses `success` and the wallet balance and daily spend
   are reduced/increased as soon as the payment is created. This reserves the
   funds while the payment is pending and prevents concurrent payments from
   spending the same balance.

An explicit `sandbox.scenario` or `X-Chenga-Scenario` takes precedence over the
wallet and legacy amount rule, and does not change the wallet balance. For
phones without a matching wallet, the legacy phone endings and default success
behavior are unchanged.

```bash
curl -X POST http://127.0.0.1:3000/v1/payments \
  -H "Authorization: Bearer $CHENGA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"amount":5000,"currency":"MWK","phone":"0991234567","network":"airtel","reference":"wallet-order"}'
```

## Manage wallets

- `GET /v1/wallets` lists wallets.
- `GET /v1/wallets/{id}` gets one wallet.
- `PATCH /v1/wallets/{id}` changes `balance`, `daily_limit`, or
  `pin_attempts_remaining`. Set either optional limit to `null` to remove it.
- `DELETE /v1/wallets/{id}` removes a wallet.

The dashboard's Wallets page can create wallets and adjust their balances.
Every wallet API response includes `"sandbox": true`.
