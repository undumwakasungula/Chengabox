# Runnable examples

These examples use only each language's standard library or built-in HTTP client. They create a sandbox payment using a phone ending in `0000`, wait for the outcome delay, and fetch the final state.

Before running an example:

1. Start Chenga locally.
2. Set `CHENGA_API_KEY` to the test key printed on the first server start.
3. Optionally set `CHENGA_BASE_URL` if Chenga uses a different local port.

Run the matching script from the project root:

```bash
node docs/examples/js/payment.js
python docs/examples/python/payment.py
php docs/examples/php/payment.php
```

- [JavaScript (Node.js)](js/payment.js)
- [Python](python/payment.py)
- [PHP](php/payment.php)

Each example uses fake data and never connects to a real payment network.
