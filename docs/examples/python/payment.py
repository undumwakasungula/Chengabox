import json
import os
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

BASE_URL = os.environ.get("CHENGA_BASE_URL", "http://127.0.0.1:3000").rstrip("/")
API_KEY = os.environ.get("CHENGA_API_KEY")

if not API_KEY:
    raise RuntimeError("Set CHENGA_API_KEY to the test key printed by Chenga.")


def request_json(method, path, payload=None):
    headers = {"Authorization": f"Bearer {API_KEY}"}
    body = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        body = json.dumps(payload).encode("utf-8")

    request = Request(f"{BASE_URL}{path}", data=body, headers=headers, method=method)
    try:
        with urlopen(request, timeout=10) as response:
            result = json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        result = json.loads(error.read().decode("utf-8"))
        raise RuntimeError(f"{result['code']}: {result['message']}") from error

    if result["status"] == "error":
        raise RuntimeError(f"{result['code']}: {result['message']}")
    return result["data"]


created = request_json(
    "POST",
    "/v1/payments",
    {
        "amount": 5000,
        "currency": "MWK",
        "phone": "0991230000",
        "network": "airtel",
        "reference": f"python-example-{int(time.time())}",
    },
)
print("Created:", created)

time.sleep(3.5)
verified = request_json("GET", f"/v1/payments/{created['id']}")
print("Verified:", verified)
