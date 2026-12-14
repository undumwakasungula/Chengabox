const baseUrl = process.env.CHENGA_BASE_URL ?? "http://127.0.0.1:3000";
const apiKey = process.env.CHENGA_API_KEY;

if (!apiKey) {
  throw new Error("Set CHENGA_API_KEY to the test key printed by Chenga.");
}

async function request(path, options = {}) {
  const response = await fetch(new URL(path, baseUrl), {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  const result = await response.json();
  if (!response.ok || result.status === "error") {
    throw new Error(`${result.code}: ${result.message}`);
  }
  return result.data;
}

const created = await request("/v1/payments", {
  method: "POST",
  body: JSON.stringify({
    amount: 5000,
    currency: "MWK",
    phone: "0991230000",
    network: "airtel",
    reference: `js-example-${Date.now()}`,
  }),
});

console.log("Created:", created);
await new Promise((resolve) => setTimeout(resolve, 3500));
const verified = await request(`/v1/payments/${encodeURIComponent(created.id)}`);
console.log("Verified:", verified);
