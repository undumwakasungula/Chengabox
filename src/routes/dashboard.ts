import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import Database from "better-sqlite3";
import { z } from "zod";
import {
  getPayment,
  deleteWallet,
  getWebhookSettings,
  listPayments,
  listWebhookDeliveries,
  listWallets,
} from "../db/queries.js";
import {
  createPaymentSchema,
  errorResponse,
  isPlausibleMalawiPhone,
  successResponse,
} from "../shapes/payment.js";
import { ScenarioEngine } from "../scenarios/engine.js";
import {
  findMatchingScenarioRule,
  scenarioCatalogue,
  type ScenarioRule,
} from "../scenarios/rules.js";
import { WebhookDispatcher } from "../webhooks/dispatcher.js";
import { createSandboxPayment, selectScenario } from "./payments.js";
import {
  createWalletSchema,
  updateWalletSchema,
  walletResponse,
} from "../shapes/wallet.js";
import { createWalletRecord, updateWalletRecord } from "../wallets/service.js";

export function registerDashboardRoutes(
  app: FastifyInstance,
  db: Database.Database,
  engine: ScenarioEngine,
  dispatcher: WebhookDispatcher,
  delayMs: number,
  lateWebhookDelayMs: number,
  rules: ScenarioRule[] = []
): void {
  const dashboardPath = fileURLToPath(new URL("../../dashboard/", import.meta.url));
  const serveFile = (name: string, contentType: string) => (_request: unknown, reply: {
    type: (value: string) => { send: (content: string) => unknown };
  }) => reply.type(contentType).send(fs.readFileSync(path.join(dashboardPath, name), "utf8"));

  app.get("/", serveFile("index.html", "text/html; charset=utf-8"));
  app.get("/webhooks.html", serveFile("webhooks.html", "text/html; charset=utf-8"));
  app.get("/settings.html", serveFile("settings.html", "text/html; charset=utf-8"));
  app.get("/scenarios.html", serveFile("scenarios.html", "text/html; charset=utf-8"));
  app.get("/wallets.html", serveFile("wallets.html", "text/html; charset=utf-8"));
  app.get("/styles.css", serveFile("styles.css", "text/css; charset=utf-8"));
  app.get("/app.js", serveFile("app.js", "text/javascript; charset=utf-8"));

  app.get("/dashboard/api/payments", async (_request, reply) => {
    const payments = listPayments(db, 100, 0).map((payment) => ({
      id: payment.id,
      amount: payment.amount,
      currency: payment.currency,
      phone: payment.phone,
      reference: payment.reference,
      state: payment.state,
      scenario: payment.scenario,
      created_at: payment.created_at,
    }));
    return reply.send(successResponse({ payments }));
  });

  app.post("/dashboard/api/payments", async (request, reply) => {
    const body = createPaymentSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send(errorResponse(
        "invalid_payment",
        "Enter a positive integer amount, MWK currency, a valid phone, a network, and a reference."
      ));
    }
    if (!isPlausibleMalawiPhone(body.data.phone)) {
      return reply.code(400).send(errorResponse(
        "invalid_phone",
        "Phone number must be a valid Malawian number."
      ));
    }

    const selected = selectScenario(
      body.data.sandbox?.scenario,
      undefined,
      body.data.amount,
      body.data.phone
    );
    if (!selected.scenario) {
      return reply.code(400).send(errorResponse("invalid_scenario", selected.message));
    }
    const hasExplicitScenario = body.data.sandbox?.scenario !== undefined;
    const ruleScenario = !hasExplicitScenario && body.data.amount !== 13
      ? findMatchingScenarioRule(rules, body.data)
      : undefined;
    const scenario = ruleScenario ?? selected.scenario;
    if (scenario === "network_unavailable") {
      return reply.code(503).send(errorResponse(
        "network_unavailable",
        "The simulated mobile network is unavailable. Retry the request."
      ));
    }
    if (scenario === "server_error") {
      return reply.code(500).send(errorResponse(
        "server_error",
        "The simulated payment service failed. Retry the request."
      ));
    }

    const payment = createSandboxPayment(
      db,
      engine,
      body.data,
      scenario,
      body.data.sandbox?.delay_ms,
      !hasExplicitScenario && ruleScenario === undefined
    );
    return reply.code(201).send(successResponse({
      id: payment.id,
      amount: payment.amount,
      currency: payment.currency,
      phone: payment.phone,
      network: payment.network,
      reference: payment.reference,
      state: payment.state,
      scenario: payment.scenario,
      created_at: payment.created_at,
    }));
  });

  app.get("/dashboard/api/scenarios", async (_request, reply) => {
    return reply.send(successResponse({ scenarios: scenarioCatalogue }));
  });

  app.get("/dashboard/api/wallets", async (_request, reply) => {
    return reply.send(successResponse({
      wallets: listWallets(db).map(walletResponse),
    }));
  });

  app.post("/dashboard/api/wallets", async (request, reply) => {
    const body = createWalletSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send(errorResponse(
        "invalid_wallet",
        "Enter a valid phone, network, non-negative integer balance, and optional limits."
      ));
    }
    if (!isPlausibleMalawiPhone(body.data.phone)) {
      return reply.code(400).send(errorResponse(
        "invalid_phone",
        "Phone number is not a valid Malawian number."
      ));
    }

    const wallet = createWalletRecord(db, body.data);
    if (!wallet) {
      return reply.code(409).send(errorResponse(
        "wallet_exists",
        "A wallet already exists for this phone and network."
      ));
    }
    return reply.code(201).send(successResponse({ wallet: walletResponse(wallet) }));
  });

  app.patch("/dashboard/api/wallets/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = updateWalletSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send(errorResponse(
        "invalid_wallet",
        "Provide at least one wallet field using non-negative integers."
      ));
    }

    const wallet = updateWalletRecord(db, id, body.data);
    if (!wallet) {
      return reply.code(404).send(errorResponse("not_found", "Wallet was not found."));
    }
    return reply.send(successResponse({ wallet: walletResponse(wallet) }));
  });

  app.delete("/dashboard/api/wallets/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!deleteWallet(db, id)) {
      return reply.code(404).send(errorResponse("not_found", "Wallet was not found."));
    }
    return reply.send(successResponse({ deleted: true }));
  });

  app.post("/dashboard/api/payments/:id/resolve", async (request, reply) => {
    const { id } = request.params as { id: string };
    const payment = getPayment(db, id);
    if (!payment) {
      return reply.code(404).send(errorResponse("not_found", "Payment was not found."));
    }
    if (payment.state !== "pending") {
      return reply.code(409).send(errorResponse(
        "invalid_state",
        "Only pending payments can be resolved."
      ));
    }

    const body = z.object({ state: z.enum(["success", "failed"]) }).safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send(errorResponse(
        "invalid_state",
        "Choose success or failed to resolve this payment."
      ));
    }
    const updated = engine.resolve(
      id,
      body.data.state,
      body.data.state === "failed" ? "payment_failed" : null
    );
    return reply.send(successResponse(updated));
  });

  app.get("/dashboard/api/webhooks", async (_request, reply) => {
    return reply.send(successResponse({
      deliveries: listWebhookDeliveries(db, 100, 0),
    }));
  });

  app.post("/dashboard/api/webhooks/:id/replay", async (request, reply) => {
    const { id } = request.params as { id: string };
    const deliveries = await dispatcher.replay(id);
    if (!deliveries) {
      return reply.code(404).send(errorResponse(
        "not_found",
        "Webhook delivery was not found."
      ));
    }
    return reply.send(successResponse({ deliveries }));
  });

  app.get("/dashboard/api/settings", async (_request, reply) => {
    const settings = getWebhookSettings(db);
    return reply.send(successResponse({
      api_key_prefix: "sk_test_...",
      default_callback_url: settings?.default_url ?? null,
      webhook_secret: settings?.secret ?? "",
      delay_ms: delayMs,
      late_webhook_delay_ms: lateWebhookDelayMs,
    }));
  });
}
