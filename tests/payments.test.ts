import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import crypto from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import { buildServer, type BuiltServer } from "../src/server.js";
import type { Config } from "../src/config.js";
import type { ScenarioRule } from "../src/scenarios/rules.js";

const servers: BuiltServer[] = [];
const tempDirs: string[] = [];
const receiverServers: Server[] = [];

function setup(
  delayMs = 5,
  rules: ScenarioRule[] = [],
  chaos: Config["chaos"] = { failureRate: 0, delayJitterMs: 0 }
): BuiltServer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chenga-test-"));
  tempDirs.push(dir);
  const server = buildServer({
    dbPath: path.join(dir, "sandbox.db"),
    delayMs,
    lateWebhookDelayMs: 300,
    apiKey: "sk_test_phase1",
    config: {
      port: 3000,
      delayMs,
      lateWebhookDelayMs: 300,
      dbPath: path.join(dir, "sandbox.db"),
      defaultCallbackUrl: null,
      rules,
      chaos,
    },
    webhookOptions: { retryDelaysMs: [5, 10], timeoutMs: 500 },
  });
  servers.push(server);
  return server;
}

function headers() {
  return {
    authorization: "Bearer sk_test_phase1",
    "content-type": "application/json",
  };
}

async function create(
  server: BuiltServer,
  phone: string,
  amount = 5000,
  callbackUrl?: string
) {
  return server.app.inject({
    method: "POST",
    url: "/v1/payments",
    headers: headers(),
    payload: {
      amount,
      currency: "MWK",
      phone,
      network: "airtel",
      reference: "order-test",
      callback_url: callbackUrl,
    },
  });
}

async function startReceiver(
  handle: (request: IncomingMessage, response: ServerResponse, body: string) => void
): Promise<{ server: Server; url: string }> {
  const receiver = createServer((request, response) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      body += chunk;
    });
    request.on("end", () => handle(request, response, body));
  });
  receiverServers.push(receiver);
  await new Promise<void>((resolve) => receiver.listen(0, "127.0.0.1", resolve));
  const address = receiver.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not read the webhook receiver address.");
  }
  return { server: receiver, url: `http://127.0.0.1:${address.port}/webhook` };
}

async function waitFor(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 1500;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  if (!condition()) {
    throw new Error("Timed out waiting for the webhook receiver.");
  }
}

afterEach(async () => {
  for (const server of servers.splice(0)) {
    await server.app.close();
    server.db.close();
  }
  for (const receiver of receiverServers.splice(0)) {
    receiver.closeAllConnections();
    await new Promise<void>((resolve) => receiver.close(() => resolve()));
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("payments API", () => {
  it("requires authentication", async () => {
    const server = setup();
    const response = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      payload: {},
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ status: "error", sandbox: true, code: "unauthorized" });
  });

  it("validates invalid phone and amount", async () => {
    const server = setup();
    const invalidPhone = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: headers(),
      payload: { amount: 5000, currency: "MWK", phone: "088123", network: "tnm", reference: "x" },
    });
    expect(invalidPhone.statusCode).toBe(400);
    expect(invalidPhone.json()).toMatchObject({ code: "invalid_phone", sandbox: true });

    const invalidAmount = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: headers(),
      payload: { amount: 12.5, currency: "MWK", phone: "0991230000", network: "airtel", reference: "x" },
    });
    expect(invalidAmount.statusCode).toBe(400);
    expect(invalidAmount.json()).toMatchObject({ code: "invalid_amount", sandbox: true });
  });

  it("returns consistent errors for missing and invalid payment fields", async () => {
    const server = setup();
    const cases = [
      { payload: {}, code: "missing_field" },
      {
        payload: { amount: 10, currency: "USD", phone: "0991234567", network: "airtel", reference: "ref" },
        code: "missing_field",
      },
      {
        payload: { amount: 10, currency: "MWK", phone: "0991234567", network: "unknown", reference: "ref" },
        code: "missing_field",
      },
      {
        payload: { amount: 10, currency: "MWK", phone: "0991234567", network: "airtel", reference: "   " },
        code: "missing_field",
      },
      {
        payload: { amount: 10, currency: "MWK", phone: "0991234567", network: "airtel", reference: "ref", callback_url: "not-a-url" },
        code: "invalid_callback_url",
      },
    ];

    for (const testCase of cases) {
      const response = await server.app.inject({
        method: "POST",
        url: "/v1/payments",
        headers: headers(),
        payload: testCase.payload,
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
        status: "error",
        sandbox: true,
        code: testCase.code,
      });
    }
  });

  it("validates payment pagination and formats unsupported content-type errors", async () => {
    const server = setup();
    const invalidList = await server.app.inject({
      method: "GET",
      url: "/v1/payments?limit=abc",
      headers: headers(),
    });
    expect(invalidList.statusCode).toBe(400);
    expect(invalidList.json()).toMatchObject({ code: "invalid_query", sandbox: true });

    const invalidContentType = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: {
        authorization: headers().authorization,
        "content-type": "application/octet-stream",
      },
      payload: "not-json",
    });
    expect(invalidContentType.statusCode).toBe(415);
    expect(invalidContentType.json()).toMatchObject({
      code: "invalid_content_type",
      sandbox: true,
    });
  });

  it("lists and retrieves a payment", async () => {
    const server = setup();
    const created = await create(server, "0991230000");
    expect(created.statusCode).toBe(201);
    const id = created.json().data.id;

    const getResponse = await server.app.inject({
      method: "GET",
      url: `/v1/payments/${id}`,
      headers: headers(),
    });
    expect(getResponse.statusCode).toBe(200);
    expect(getResponse.json().sandbox).toBe(true);

    const listResponse = await server.app.inject({
      method: "GET",
      url: "/v1/payments",
      headers: headers(),
    });
    expect(listResponse.statusCode).toBe(200);
    expect(listResponse.json().data.payments).toHaveLength(1);
  });

  it("returns success for phone ending 0000", async () => {
    const server = setup();
    const created = await create(server, "0991230000");
    const id = created.json().data.id;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const payment = await server.app.inject({ method: "GET", url: `/v1/payments/${id}`, headers: headers() });
    expect(payment.json().data.state).toBe("success");
  });

  it("returns failed for phone ending 0001", async () => {
    const server = setup();
    const created = await create(server, "0991230001");
    const id = created.json().data.id;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const payment = await server.app.inject({ method: "GET", url: `/v1/payments/${id}`, headers: headers() });
    expect(payment.json().data.state).toBe("failed");
  });

  it("stays pending for phone ending 0002 and can be resolved", async () => {
    const server = setup();
    const created = await create(server, "0991230002");
    const id = created.json().data.id;
    await new Promise((resolve) => setTimeout(resolve, 20));

    const fetched = await server.app.inject({ method: "GET", url: `/v1/payments/${id}`, headers: headers() });
    expect(fetched.json().data.state).toBe("pending");

    const resolved = await server.app.inject({
      method: "POST",
      url: `/v1/payments/${id}/resolve`,
      headers: headers(),
      payload: { state: "success" },
    });
    expect(resolved.statusCode).toBe(200);
    expect(resolved.json().data.state).toBe("success");
  });

  it("expires for phone ending 0003", async () => {
    const server = setup();
    const created = await create(server, "+265912300003");
    const id = created.json().data.id;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const payment = await server.app.inject({ method: "GET", url: `/v1/payments/${id}`, headers: headers() });
    expect(payment.json().data.state).toBe("expired");
    expect(payment.json().data.failure_code).toBe("payment_expired");
  });

  it("supports duplicate and late-success scenarios", async () => {
    const server = setup();
    for (const phone of ["0991230004", "0991230005"]) {
      const created = await create(server, phone);
      const id = created.json().data.id;
      await new Promise((resolve) => setTimeout(resolve, 20));
      const payment = await server.app.inject({ method: "GET", url: `/v1/payments/${id}`, headers: headers() });
      expect(payment.json().data.state).toBe("success");
    }
  });

  it("returns insufficient_funds for amount 13", async () => {
    const server = setup();
    const created = await create(server, "0991239999", 13);
    expect(created.statusCode).toBe(201);
    const id = created.json().data.id;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const payment = await server.app.inject({ method: "GET", url: `/v1/payments/${id}`, headers: headers() });
    expect(payment.json().data.state).toBe("failed");
    expect(payment.json().data.failure_code).toBe("insufficient_funds");
  });

  it("uses explicit scenarios before headers and legacy inputs", async () => {
    const server = setup(1000);
    const bodyOverride = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: { ...headers(), "x-chenga-scenario": "timeout" },
      payload: {
        amount: 13,
        currency: "MWK",
        phone: "0991230002",
        network: "airtel",
        reference: "body-wins",
        sandbox: { scenario: "success", delay_ms: 0 },
      },
    });
    expect(bodyOverride.statusCode).toBe(201);
    expect(bodyOverride.json().data.scenario).toBe("success");
    const bodyPaymentId = bodyOverride.json().data.id as string;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const bodyPayment = await server.app.inject({
      method: "GET",
      url: `/v1/payments/${bodyPaymentId}`,
      headers: headers(),
    });
    expect(bodyPayment.json().data.state).toBe("success");

    const headerOverride = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: { ...headers(), "x-chenga-scenario": "wrong_pin" },
      payload: {
        amount: 13,
        currency: "MWK",
        phone: "0991230000",
        network: "airtel",
        reference: "header-wins",
        sandbox: { delay_ms: 0 },
      },
    });
    expect(headerOverride.statusCode).toBe(201);
    expect(headerOverride.json().data.scenario).toBe("wrong_pin");
    const headerPaymentId = headerOverride.json().data.id as string;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const headerPayment = await server.app.inject({
      method: "GET",
      url: `/v1/payments/${headerPaymentId}`,
      headers: headers(),
    });
    expect(headerPayment.json().data).toMatchObject({
      state: "failed",
      failure_code: "wrong_pin",
    });
  });

  it("rejects unknown body and header scenarios with the valid names", async () => {
    const server = setup();
    const payload = {
      amount: 5000,
      currency: "MWK",
      phone: "0991234567",
      network: "airtel",
      reference: "invalid-scenario",
    };
    const invalidBody = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: { ...headers(), "x-chenga-scenario": "success" },
      payload: { ...payload, sandbox: { scenario: "not_a_scenario" } },
    });
    expect(invalidBody.statusCode).toBe(400);
    expect(invalidBody.json()).toMatchObject({
      code: "invalid_scenario",
      message: expect.stringContaining("wrong_pin"),
      sandbox: true,
    });

    const invalidHeader = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: { ...headers(), "x-chenga-scenario": "not_a_scenario" },
      payload,
    });
    expect(invalidHeader.statusCode).toBe(400);
    expect(invalidHeader.json()).toMatchObject({ code: "invalid_scenario" });
    expect(server.db.prepare("SELECT COUNT(*) AS count FROM payments").get()).toEqual({ count: 0 });
  });

  it("applies first-match rules after explicit scenarios and the amount-13 rule", async () => {
    const server = setup(5, [
      { when: { network: "airtel" }, then: "failed" },
      {
        when: {
          network: "tnm",
          amount_gt: 5000,
          amount_lt: 9000,
          amount_eq: 6000,
          reference_starts_with: "RULE-",
          phone_starts_with: "099",
          phone_ends_with: "7777",
        },
        then: "wrong_pin",
      },
      { when: { amount_eq: 13 }, then: "success" },
    ]);
    const payload = {
      amount: 6000,
      currency: "MWK",
      phone: "0991237777",
      network: "airtel",
      reference: "RULE-first",
    };

    const firstMatch = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: headers(),
      payload,
    });
    expect(firstMatch.statusCode).toBe(201);
    expect(firstMatch.json().data.scenario).toBe("failed");

    const allConditions = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: headers(),
      payload: { ...payload, network: "tnm" },
    });
    expect(allConditions.statusCode).toBe(201);
    expect(allConditions.json().data.scenario).toBe("wrong_pin");

    const mismatches = [
      { amount: 5000 },
      { amount: 9000 },
      { reference: "OTHER-6000" },
      { phone: "0991237778" },
    ];
    for (const mismatch of mismatches) {
      const response = await server.app.inject({
        method: "POST",
        url: "/v1/payments",
        headers: headers(),
        payload: { ...payload, ...mismatch, network: "tnm" },
      });
      expect(response.statusCode).toBe(201);
      expect(response.json().data.scenario).toBe("success");
    }

    const amount13 = await create(server, "0991234567", 13);
    expect(amount13.json().data.scenario).toBe("insufficient_funds");

    const explicit = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: headers(),
      payload: { ...payload, sandbox: { scenario: "success", delay_ms: 0 } },
    });
    expect(explicit.statusCode).toBe(201);
    expect(explicit.json().data.scenario).toBe("success");

    const explicitHeader = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: { ...headers(), "x-chenga-scenario": "timeout" },
      payload,
    });
    expect(explicitHeader.statusCode).toBe(201);
    expect(explicitHeader.json().data.scenario).toBe("timeout");
  });

  it("returns configured network and server errors without creating payments", async () => {
    const server = setup(5, [
      { when: { reference_starts_with: "OFFLINE-" }, then: "network_unavailable" },
      { when: { reference_starts_with: "ERROR-" }, then: "server_error" },
    ]);

    for (const [reference, statusCode] of [
      ["OFFLINE-payment", 503],
      ["ERROR-payment", 500],
    ] as const) {
      const response = await server.app.inject({
        method: "POST",
        url: "/v1/payments",
        headers: headers(),
        payload: {
          amount: 5000,
          currency: "MWK",
          phone: "0991234567",
          network: "airtel",
          reference,
        },
      });
      expect(response.statusCode).toBe(statusCode);
      expect(response.json()).toMatchObject({
        status: "error",
        code: reference.startsWith("OFFLINE-") ? "network_unavailable" : "server_error",
        sandbox: true,
      });
    }
    expect(server.db.prepare("SELECT COUNT(*) AS count FROM payments").get()).toEqual({ count: 0 });
  });

  it("uses seeded chaos decisions repeatably and adds delay jitter", async () => {
    const chaos = { failureRate: 0.5, delayJitterMs: 1000, seed: 42 };
    const first = setup(0, [], chaos);
    const second = setup(0, [], chaos);
    const firstDecisions = Array.from({ length: 8 }, () => first.engine.shouldFailAutomatically());
    const secondDecisions = Array.from({ length: 8 }, () => second.engine.shouldFailAutomatically());
    expect(firstDecisions).toEqual(secondDecisions);

    const jittered = setup(0, [], { failureRate: 0, delayJitterMs: 1000, seed: 42 });
    const created = await jittered.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: headers(),
      payload: {
        amount: 5000,
        currency: "MWK",
        phone: "0991234567",
        network: "airtel",
        reference: "jittered",
        sandbox: { scenario: "success" },
      },
    });
    const paymentId = created.json().data.id as string;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const payment = await jittered.app.inject({
      method: "GET",
      url: `/v1/payments/${paymentId}`,
      headers: headers(),
    });
    expect(payment.json().data.state).toBe("pending");
  });

  it("implements every documented scenario and keeps the catalogue in sync", async () => {
    const server = setup();
    const catalogueResponse = await server.app.inject({
      method: "GET",
      url: "/v1/scenarios",
      headers: headers(),
    });
    expect(catalogueResponse.statusCode).toBe(200);
    const catalogue = catalogueResponse.json().data.scenarios as Array<{
      name: string;
      resulting_state: string;
      failure_code: string | null;
      affects_webhooks: boolean;
    }>;
    const docs = fs.readFileSync(path.resolve("docs", "scenarios.md"), "utf8");
    const documentedNames = [...docs.matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1]);
    expect(documentedNames).toEqual(catalogue.map((scenario) => scenario.name));
    expect(catalogueResponse.json().sandbox).toBe(true);

    for (const scenario of catalogue) {
      const response = await server.app.inject({
        method: "POST",
        url: "/v1/payments",
        headers: headers(),
        payload: {
          amount: 5000,
          currency: "MWK",
          phone: "0991234567",
          network: "airtel",
          reference: `scenario-${scenario.name}`,
          sandbox: { scenario: scenario.name, delay_ms: 0 },
        },
      });

      if (scenario.name === "network_unavailable" || scenario.name === "server_error") {
        const statusCode = scenario.name === "network_unavailable" ? 503 : 500;
        expect(response.statusCode).toBe(statusCode);
        expect(response.json()).toMatchObject({
          status: "error",
          sandbox: true,
          code: scenario.name,
        });
        continue;
      }

      expect(response.statusCode).toBe(201);
      expect(response.json().data.scenario).toBe(scenario.name);
      const id = response.json().data.id as string;
      await new Promise((resolve) => setTimeout(resolve, 15));
      const paymentResponse = await server.app.inject({
        method: "GET",
        url: `/v1/payments/${id}`,
        headers: headers(),
      });
      expect(paymentResponse.json().data.state).toBe(scenario.resulting_state);
      expect(paymentResponse.json().data.failure_code).toBe(scenario.failure_code);
    }

    const noWebhookPayment = server.db.prepare(
      "SELECT id FROM payments WHERE scenario = 'success_no_webhook'"
    ).get() as { id: string };
    const noWebhookCount = server.db.prepare(
      "SELECT COUNT(*) AS count FROM webhook_deliveries WHERE payment_id = ?"
    ).get(noWebhookPayment.id) as { count: number };
    expect(noWebhookCount.count).toBe(0);

    const duplicatePayment = server.db.prepare(
      "SELECT id FROM payments WHERE scenario = 'duplicate_webhook'"
    ).get() as { id: string };
    const duplicateCount = server.db.prepare(
      "SELECT COUNT(*) AS count FROM webhook_deliveries WHERE payment_id = ?"
    ).get(duplicatePayment.id) as { count: number };
    expect(duplicateCount.count).toBe(2);
  });

  it("shows the catalogue and creates a selected payment in the dashboard", async () => {
    const server = setup(5, [
      { when: { reference_starts_with: "DASH-" }, then: "wrong_pin" },
    ]);
    const page = await server.app.inject({ method: "GET", url: "/scenarios.html" });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("scenarios-body");

    const catalogue = await server.app.inject({
      method: "GET",
      url: "/dashboard/api/scenarios",
    });
    expect(catalogue.statusCode).toBe(200);
    expect(catalogue.json().data.scenarios).toHaveLength(15);

    const created = await server.app.inject({
      method: "POST",
      url: "/dashboard/api/payments",
      payload: {
        amount: 5000,
        currency: "MWK",
        phone: "0991234567",
        network: "airtel",
        reference: "dashboard-payment",
        sandbox: { scenario: "below_minimum", delay_ms: 0 },
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().data.scenario).toBe("below_minimum");

    const rulePayment = await server.app.inject({
      method: "POST",
      url: "/dashboard/api/payments",
      payload: {
        amount: 5000,
        currency: "MWK",
        phone: "0991234567",
        network: "airtel",
        reference: "DASH-rule",
      },
    });
    expect(rulePayment.statusCode).toBe(201);
    expect(rulePayment.json().data.scenario).toBe("wrong_pin");
  });

  it("returns not_found for unknown payments", async () => {
    const server = setup();
    const response = await server.app.inject({
      method: "GET",
      url: "/v1/payments/pay_missing",
      headers: headers(),
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ code: "not_found", sandbox: true });
  });

  it("validates payment resolution and returns shaped not-found errors", async () => {
    const server = setup();
    const missing = await server.app.inject({
      method: "POST",
      url: "/v1/payments/pay_missing/resolve",
      headers: headers(),
      payload: { state: "success" },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ code: "not_found", sandbox: true });

    const created = await create(server, "0991230002");
    const id = created.json().data.id as string;
    const invalid = await server.app.inject({
      method: "POST",
      url: `/v1/payments/${id}/resolve`,
      headers: headers(),
      payload: { state: "unknown" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ code: "invalid_state", sandbox: true });

    const resolved = await server.app.inject({
      method: "POST",
      url: `/v1/payments/${id}/resolve`,
      headers: headers(),
      payload: { state: "success" },
    });
    expect(resolved.statusCode).toBe(200);
    const repeated = await server.app.inject({
      method: "POST",
      url: `/v1/payments/${id}/resolve`,
      headers: headers(),
      payload: { state: "failed" },
    });
    expect(repeated.statusCode).toBe(409);
    expect(repeated.json()).toMatchObject({ code: "invalid_state", sandbox: true });
  });

  it("returns shaped errors for unknown routes and webhook replays", async () => {
    const server = setup();
    const unknownRoute = await server.app.inject({
      method: "GET",
      url: "/v1/not-a-route",
      headers: headers(),
    });
    expect(unknownRoute.statusCode).toBe(404);
    expect(unknownRoute.json()).toMatchObject({ code: "not_found", sandbox: true });

    const replay = await server.app.inject({
      method: "POST",
      url: "/v1/webhooks/deliveries/whd_missing/replay",
      headers: { authorization: headers().authorization },
    });
    expect(replay.statusCode).toBe(404);
    expect(replay.json()).toMatchObject({ code: "not_found", sandbox: true });

    const invalidList = await server.app.inject({
      method: "GET",
      url: "/v1/webhooks/deliveries?offset=-1",
      headers: headers(),
    });
    expect(invalidList.statusCode).toBe(400);
    expect(invalidList.json()).toMatchObject({ code: "invalid_query", sandbox: true });
  });

  it("generates repeatable fake people, phones and Malawi locations", async () => {
    const server = setup();
    const people = await server.app.inject({
      method: "GET",
      url: "/v1/testdata/people?count=10&seed=42",
      headers: headers(),
    });
    const repeatedPeople = await server.app.inject({
      method: "GET",
      url: "/v1/testdata/people?count=10&seed=42",
      headers: headers(),
    });
    expect(people.statusCode).toBe(200);
    expect(people.json().data.people).toEqual(repeatedPeople.json().data.people);
    expect(people.json().data.people).toHaveLength(10);
    expect(people.json().data.people[0]).toMatchObject({
      fake: true,
      national_id: expect.stringMatching(/^FAKE-NID-/),
    });

    const phones = await server.app.inject({
      method: "GET",
      url: "/v1/testdata/phones?network=airtel&count=5&seed=42",
      headers: headers(),
    });
    const repeatedPhones = await server.app.inject({
      method: "GET",
      url: "/v1/testdata/phones?network=airtel&count=5&seed=42",
      headers: headers(),
    });
    expect(phones.json().data.phones).toHaveLength(5);
    expect(phones.json().data.phones).toEqual(repeatedPhones.json().data.phones);
    expect(new Set(phones.json().data.phones.map(
      (phone: { phone: string }) => phone.phone
    )).size).toBe(5);
    expect(phones.json().data.phones.every(
      (phone: { network: string; fake: boolean }) => phone.network === "airtel" && phone.fake
    )).toBe(true);

    const locations = await server.app.inject({
      method: "GET",
      url: "/v1/testdata/locations",
      headers: headers(),
    });
    const regions = locations.json().data.regions as Array<{ districts: string[] }>;
    expect(regions).toHaveLength(3);
    expect(regions.reduce((total, region) => total + region.districts.length, 0)).toBe(28);
  });

  it("validates test-data query parameters and requires authentication", async () => {
    const server = setup();
    const invalid = await server.app.inject({
      method: "GET",
      url: "/v1/testdata/phones?network=bank&count=0&seed=-1",
      headers: headers(),
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ code: "invalid_query", sandbox: true });

    const unauthenticated = await server.app.inject({
      method: "GET",
      url: "/v1/testdata/people",
    });
    expect(unauthenticated.statusCode).toBe(401);
    expect(unauthenticated.json()).toMatchObject({ code: "unauthorized", sandbox: true });
  });

  it("sends signed webhooks, retries failures, lists attempts, and replays", async () => {
    const calls: Array<{ body: string; signature: string | undefined }> = [];
    const receiver = await startReceiver((request, response, body) => {
      calls.push({
        body,
        signature: request.headers["x-sandbox-signature"] as string | undefined,
      });
      response.statusCode = calls.length < 3 ? 503 : 204;
      response.end();
    });
    const server = setup();
    const created = await create(server, "0991230000", 5000, receiver.url);
    const paymentId = created.json().data.id as string;
    await waitFor(() => {
      const completed = server.db.prepare(
        "SELECT COUNT(*) AS count FROM webhook_deliveries WHERE payment_id = ? AND (response_code IS NOT NULL OR error IS NOT NULL)"
      ).get(paymentId) as { count: number };
      return calls.length >= 3 && completed.count === 3;
    });

    const secret = server.db.prepare(
      "SELECT secret FROM webhook_settings WHERE id = 1"
    ).get() as { secret: string };
    const signature = crypto.createHmac("sha256", secret.secret)
      .update(calls[0].body)
      .digest("hex");
    expect(calls[0].signature).toBe(signature);
    expect(JSON.parse(calls[0].body)).toMatchObject({
      event: "payment.success",
      sandbox: true,
      data: { id: paymentId, state: "success" },
    });
    expect(calls.map((call) => call.body)).toEqual([
      calls[0].body,
      calls[0].body,
      calls[0].body,
    ]);

    const listed = await server.app.inject({
      method: "GET",
      url: "/v1/webhooks/deliveries",
      headers: headers(),
    });
    const attempts = listed.json().data.deliveries.filter(
      (delivery: { payment_id: string }) => delivery.payment_id === paymentId
    );
    expect(attempts.map((delivery: { attempt: number }) => delivery.attempt)).toEqual([3, 2, 1]);
    expect(attempts.map((delivery: { response_code: number | null }) => delivery.response_code))
      .toEqual([204, 503, 503]);

    const replay = await server.app.inject({
      method: "POST",
      url: `/v1/webhooks/deliveries/${attempts[0].id}/replay`,
      headers: { authorization: headers().authorization },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().data.deliveries[0].attempt).toBe(4);
    expect(calls).toHaveLength(4);
  });

  it("delivers duplicate events with the same payload", async () => {
    const calls: string[] = [];
    const receiver = await startReceiver((_request, response, body) => {
      calls.push(body);
      response.statusCode = 204;
      response.end();
    });
    const server = setup();
    const created = await create(server, "0991230004", 5000, receiver.url);
    const paymentId = created.json().data.id as string;
    await waitFor(() => calls.length === 2);

    expect(calls[0]).toBe(calls[1]);
    const deliveries = server.db.prepare(
      "SELECT attempt FROM webhook_deliveries WHERE payment_id = ? ORDER BY attempt"
    ).all(paymentId) as Array<{ attempt: number }>;
    expect(deliveries.map((delivery) => delivery.attempt)).toEqual([1, 2]);
  });

  it("uses the configured default callback URL", async () => {
    const calls: string[] = [];
    const receiver = await startReceiver((_request, response, body) => {
      calls.push(body);
      response.statusCode = 204;
      response.end();
    });
    const server = setup();
    server.db.prepare("UPDATE webhook_settings SET default_url = ? WHERE id = 1")
      .run(receiver.url);
    const created = await create(server, "0991230000");
    const paymentId = created.json().data.id as string;
    await waitFor(() => calls.length === 1);
    expect(JSON.parse(calls[0]).data.id).toBe(paymentId);
  });

  it("records rejected non-local webhook targets without contacting them", async () => {
    const server = setup();
    const created = await create(server, "0991230000", 5000, "https://example.com/webhook");
    const paymentId = created.json().data.id as string;
    await waitFor(() => {
      const result = server.db.prepare(
        "SELECT COUNT(*) AS count FROM webhook_deliveries WHERE payment_id = ? AND error IS NOT NULL"
      ).get(paymentId) as { count: number };
      return result.count === 3;
    });
    const errors = server.db.prepare(
      "SELECT DISTINCT error FROM webhook_deliveries WHERE payment_id = ?"
    ).get(paymentId) as { error: string };
    expect(errors.error).toContain("restricted to localhost");
  });

  it("delays the 0005 webhook after the payment succeeds", async () => {
    const calls: string[] = [];
    const receiver = await startReceiver((_request, response, body) => {
      calls.push(body);
      response.statusCode = 204;
      response.end();
    });
    const server = setup();
    const created = await create(server, "0991230005", 5000, receiver.url);
    const paymentId = created.json().data.id as string;
    await new Promise((resolve) => setTimeout(resolve, 15));

    const payment = await server.app.inject({
      method: "GET",
      url: `/v1/payments/${paymentId}`,
      headers: headers(),
    });
    expect(payment.json().data.state).toBe("success");
    expect(calls).toHaveLength(0);
    await waitFor(() => calls.length === 1);
  });

  it("serves the dashboard and keeps the webhook API authenticated", async () => {
    const server = setup();
    const page = await server.app.inject({ method: "GET", url: "/" });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("Payments");
    for (const url of ["/webhooks.html", "/settings.html", "/styles.css", "/app.js"]) {
      const asset = await server.app.inject({ method: "GET", url });
      expect(asset.statusCode).toBe(200);
    }

    const settings = await server.app.inject({ method: "GET", url: "/dashboard/api/settings" });
    expect(settings.statusCode).toBe(200);
    expect(settings.json().data.api_key_prefix).toBe("sk_test_...");
    expect(settings.json().data.webhook_secret).toHaveLength(64);

    const unauthenticated = await server.app.inject({
      method: "GET",
      url: "/v1/webhooks/deliveries",
    });
    expect(unauthenticated.statusCode).toBe(401);
  });
});
