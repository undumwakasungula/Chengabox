import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import Database from "better-sqlite3";
import { z } from "zod";
import {
  getPayment,
  getWebhookSettings,
  listPayments,
  listWebhookDeliveries,
} from "../db/queries.js";
import { errorResponse, successResponse } from "../shapes/payment.js";
import { ScenarioEngine } from "../scenarios/engine.js";
import { WebhookDispatcher } from "../webhooks/dispatcher.js";

export function registerDashboardRoutes(
  app: FastifyInstance,
  db: Database.Database,
  engine: ScenarioEngine,
  dispatcher: WebhookDispatcher,
  delayMs: number
): void {
  const dashboardPath = fileURLToPath(new URL("../../dashboard/", import.meta.url));
  const serveFile = (name: string, contentType: string) => (_request: unknown, reply: {
    type: (value: string) => { send: (content: string) => unknown };
  }) => reply.type(contentType).send(fs.readFileSync(path.join(dashboardPath, name), "utf8"));

  app.get("/", serveFile("index.html", "text/html; charset=utf-8"));
  app.get("/webhooks.html", serveFile("webhooks.html", "text/html; charset=utf-8"));
  app.get("/settings.html", serveFile("settings.html", "text/html; charset=utf-8"));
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
      created_at: payment.created_at,
    }));
    return reply.send(successResponse({ payments }));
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
    }));
  });
}
