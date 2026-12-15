import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildServer, type BuiltServer } from "../src/server.js";
import type { Config } from "../src/config.js";

const servers: BuiltServer[] = [];
const tempDirs: string[] = [];

function setup(chaos: Config["chaos"] = { failureRate: 0, delayJitterMs: 0 }): BuiltServer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chenga-wallet-test-"));
  tempDirs.push(dir);
  const server = buildServer({
    dbPath: path.join(dir, "sandbox.db"),
    delayMs: 5,
    apiKey: "sk_test_wallets",
    config: {
      port: 3000,
      delayMs: 5,
      lateWebhookDelayMs: 30_000,
      dbPath: path.join(dir, "sandbox.db"),
      defaultCallbackUrl: null,
      rules: [],
      chaos,
    },
  });
  servers.push(server);
  return server;
}

function headers() {
  return {
    authorization: "Bearer sk_test_wallets",
    "content-type": "application/json",
  };
}

async function createWallet(
  server: BuiltServer,
  wallet: Record<string, unknown> = {
    phone: "0991234567",
    network: "airtel",
    balance: 10000,
  }
) {
  return server.app.inject({
    method: "POST",
    url: "/v1/wallets",
    headers: headers(),
    payload: wallet,
  });
}

async function createPayment(
  server: BuiltServer,
  amount: number,
  phone = "0991234567",
  network = "airtel",
  sandbox?: { scenario?: string }
) {
  return server.app.inject({
    method: "POST",
    url: "/v1/payments",
    headers: headers(),
    payload: {
      amount,
      currency: "MWK",
      phone,
      network,
      reference: `wallet-order-${amount}`,
      ...(sandbox ? { sandbox } : {}),
    },
  });
}

afterEach(async () => {
  for (const server of servers.splice(0)) {
    await server.app.close();
    server.db.close();
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("wallet API", () => {
  it("creates, lists, reads, updates, and deletes fake wallets", async () => {
    const server = setup();
    const created = await createWallet(server, {
      phone: "0991234567",
      network: "airtel",
      balance: 10000,
      daily_limit: 6000,
      pin_attempts_remaining: 3,
    });
    expect(created.statusCode).toBe(201);
    const wallet = created.json().data.wallet;
    expect(wallet).toMatchObject({
      phone: "0991234567",
      network: "airtel",
      balance: 10000,
      daily_limit: 6000,
      pin_attempts_remaining: 3,
      fake: true,
    });

    const list = await server.app.inject({
      method: "GET",
      url: "/v1/wallets",
      headers: headers(),
    });
    expect(list.json().data.wallets).toEqual([wallet]);

    const fetched = await server.app.inject({
      method: "GET",
      url: `/v1/wallets/${wallet.id}`,
      headers: headers(),
    });
    expect(fetched.json().data.wallet).toEqual(wallet);

    const updated = await server.app.inject({
      method: "PATCH",
      url: `/v1/wallets/${wallet.id}`,
      headers: headers(),
      payload: {
        balance: 8500,
        daily_limit: null,
        pin_attempts_remaining: 1,
      },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().data.wallet).toMatchObject({
      balance: 8500,
      daily_limit: null,
      pin_attempts_remaining: 1,
    });

    const invalidUpdate = await server.app.inject({
      method: "PATCH",
      url: `/v1/wallets/${wallet.id}`,
      headers: headers(),
      payload: {},
    });
    expect(invalidUpdate.statusCode).toBe(400);

    const deleted = await server.app.inject({
      method: "DELETE",
      url: `/v1/wallets/${wallet.id}`,
      headers: { authorization: headers().authorization },
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toMatchObject({
      status: "success",
      sandbox: true,
      data: { deleted: true },
    });
    const missing = await server.app.inject({
      method: "GET",
      url: `/v1/wallets/${wallet.id}`,
      headers: headers(),
    });
    expect(missing.statusCode).toBe(404);
  });

  it("validates wallet creation, unique phone/network pairs, and authentication", async () => {
    const server = setup();
    const unauthenticated = await server.app.inject({
      method: "GET",
      url: "/v1/wallets",
    });
    expect(unauthenticated.statusCode).toBe(401);
    expect(unauthenticated.json().sandbox).toBe(true);

    const invalidPhone = await createWallet(server, {
      phone: "not-a-phone",
      network: "airtel",
      balance: 100,
    });
    expect(invalidPhone.statusCode).toBe(400);
    expect(invalidPhone.json().code).toBe("invalid_phone");

    const invalidBalance = await createWallet(server, {
      phone: "0991234567",
      network: "airtel",
      balance: -1,
    });
    expect(invalidBalance.statusCode).toBe(400);

    expect((await createWallet(server)).statusCode).toBe(201);
    const duplicate = await createWallet(server);
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().code).toBe("wallet_exists");

    const otherNetwork = await createWallet(server, {
      phone: "0991234567",
      network: "tnm",
      balance: 100,
    });
    expect(otherNetwork.statusCode).toBe(201);
  });

  it("supports wallet creation and balance adjustment in the dashboard", async () => {
    const server = setup();
    const page = await server.app.inject({ method: "GET", url: "/wallets.html" });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain("create-wallet-form");

    const created = await server.app.inject({
      method: "POST",
      url: "/dashboard/api/wallets",
      payload: {
        phone: "0991230001",
        network: "airtel",
        balance: 1000,
      },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().data.wallet.id as string;
    const adjusted = await server.app.inject({
      method: "PATCH",
      url: `/dashboard/api/wallets/${id}`,
      payload: { balance: 2500 },
    });
    expect(adjusted.json().data.wallet.balance).toBe(2500);
    const automaticPayment = await server.app.inject({
      method: "POST",
      url: "/dashboard/api/payments",
      payload: {
        amount: 500,
        currency: "MWK",
        phone: "0991230001",
        network: "airtel",
        reference: "wallet-dashboard-payment",
        sandbox: {},
      },
    });
    expect(automaticPayment.statusCode).toBe(201);
    expect(automaticPayment.json().data.scenario).toBe("success");
    const list = await server.app.inject({
      method: "GET",
      url: "/dashboard/api/wallets",
    });
    expect(list.json().data.wallets).toHaveLength(1);
  });
});

describe("wallet-backed payments", () => {
  it("uses balance and cumulative daily limits before legacy phone outcomes", async () => {
    const server = setup();
    await createWallet(server, {
      phone: "0991230001",
      network: "airtel",
      balance: 10000,
      daily_limit: 5000,
    });

    const first = await createPayment(server, 3000, "0991230001");
    expect(first.statusCode).toBe(201);
    expect(first.json().data.scenario).toBe("success");
    const firstId = first.json().data.id as string;

    const dailyLimit = await createPayment(server, 3000, "0991230001");
    expect(dailyLimit.statusCode).toBe(201);
    expect(dailyLimit.json().data.scenario).toBe("limit_exceeded");

    const insufficient = await createPayment(server, 8000, "0991230001");
    expect(insufficient.json().data.scenario).toBe("insufficient_funds");

    const wallet = await server.app.inject({
      method: "GET",
      url: "/v1/wallets",
      headers: headers(),
    });
    expect(wallet.json().data.wallets[0]).toMatchObject({
      balance: 7000,
      daily_spent_today: 3000,
    });

    await new Promise((resolve) => setTimeout(resolve, 15));
    const completed = await server.app.inject({
      method: "GET",
      url: `/v1/payments/${firstId}`,
      headers: headers(),
    });
    expect(completed.json().data.state).toBe("success");
  });

  it("lets explicit scenarios override wallet and amount rules without debiting", async () => {
    const server = setup();
    await createWallet(server, {
      phone: "0991230000",
      network: "airtel",
      balance: 10000,
    });

    const explicitBody = await createPayment(
      server,
      13,
      "0991230000",
      "airtel",
      { scenario: "success" }
    );
    expect(explicitBody.json().data.scenario).toBe("success");

    const explicitHeader = await server.app.inject({
      method: "POST",
      url: "/v1/payments",
      headers: { ...headers(), "x-chenga-scenario": "wrong_pin" },
      payload: {
        amount: 1000,
        currency: "MWK",
        phone: "0991230000",
        network: "airtel",
        reference: "explicit-header",
      },
    });
    expect(explicitHeader.json().data.scenario).toBe("wrong_pin");

    const legacyAmount = await createPayment(server, 13, "0991230000");
    expect(legacyAmount.json().data.scenario).toBe("insufficient_funds");

    const wallet = await server.app.inject({
      method: "GET",
      url: "/v1/wallets",
      headers: headers(),
    });
    expect(wallet.json().data.wallets[0].balance).toBe(10000);
  });

  it("applies automatic chaos before wallet outcomes but not explicit scenarios", async () => {
    const server = setup({ failureRate: 1, delayJitterMs: 0, seed: 1 });
    await createWallet(server, {
      phone: "0991234567",
      network: "airtel",
      balance: 10000,
    });

    const randomized = await createPayment(server, 1000);
    expect(randomized.json().data.scenario).toBe("failed");

    const explicit = await createPayment(server, 2000, "0991234567", "airtel", {
      scenario: "success",
    });
    expect(explicit.json().data.scenario).toBe("success");

    const wallet = await server.app.inject({
      method: "GET",
      url: "/v1/wallets",
      headers: headers(),
    });
    expect(wallet.json().data.wallets[0]).toMatchObject({
      balance: 10000,
      daily_spent_today: 0,
    });
  });

  it("reserves wallet balance atomically across concurrent payments", async () => {
    const server = setup();
    await createWallet(server, {
      phone: "0991234567",
      network: "airtel",
      balance: 5000,
    });

    const payments = await Promise.all([
      createPayment(server, 4000),
      createPayment(server, 4000),
    ]);
    expect(payments.map((payment) => payment.json().data.scenario).sort()).toEqual([
      "insufficient_funds",
      "success",
    ]);

    const wallet = await server.app.inject({
      method: "GET",
      url: "/v1/wallets",
      headers: headers(),
    });
    expect(wallet.json().data.wallets[0].balance).toBe(1000);
  });
});
