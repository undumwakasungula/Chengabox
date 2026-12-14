# Synthetic test data

The test-data endpoints return generated values intended only for local sandbox development. They do not use live personal data.

| Endpoint | Optional query parameters | Response |
|---|---|---|
| `/v1/testdata/people` | `count` (default 10), `seed` (default 42) | Synthetic names and visibly invalid `FAKE-NID-...` identifiers |
| `/v1/testdata/phones` | `network` (`airtel` or `tnm`), `count` (default 10), `seed` (default 42) | Fabricated Malawi-style phone values, each marked `fake: true` |
| `/v1/testdata/locations` | None | Malawi's Northern, Central, and Southern regions and their 28 districts |

Counts must be from 1 to 100. Seeds must be unsigned 32-bit integers. Reusing the same seed and parameters produces the same result. Phone examples can repeat when a requested count exceeds the available fixture values.

Example:

```bash
curl "http://127.0.0.1:3000/v1/testdata/people?count=3&seed=42" \
  -H "Authorization: Bearer $CHENGA_API_KEY"
```

**Do not use the generated phone numbers to contact anyone.** They are test fixtures and may not correspond to a real reachable subscriber.
