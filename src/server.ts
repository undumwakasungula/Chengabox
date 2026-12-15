import Fastify, { type FastifyInstance } from "fastify";
import type Database from "better-sqlite3";
import crypto from "node:crypto";
import { loadConfig, type Config } from "./config.js";
import { openDatabase } from "./db/schema.js";
import { generateApiKey } from "./auth.js";
import { registerPaymentRoutes } from "./routes/payments.js";
import { registerWebhookRoutes } from "./routes/webhooks.js";
import { registerDashboardRoutes } from "./routes/dashboard.js";
import { registerTestdataRoutes } from "./routes/testdata.js";
import { registerWalletRoutes } from "./routes/wallets.js";
import { ScenarioEngine } from "./scenarios/engine.js";
import { WebhookDispatcher, type WebhookDispatcherOptions } from "./webhooks/dispatcher.js";
import { errorResponse } from "./shapes/payment.js";

export interface ServerOptions {
  dbPath?: string;
  delayMs?: number;
  lateWebhookDelayMs?: number;
  defaultCallbackUrl?: string | null;
  apiKey?: string;
  config?: Config;
  webhookOptions?: WebhookDispatcherOptions;
}

export interface BuiltServer {
  app: FastifyInstance;
  db: Database.Database;
  engine: ScenarioEngine;
  dispatcher: WebhookDispatcher;
  apiKey: string;
}

export function buildServer(options: ServerOptions = {}): BuiltServer {
  const config = options.config ?? loadConfig();
  const db = openDatabase(options.dbPath ?? config.dbPath);
  const apiKey = generateApiKey(db, options.apiKey);

  if (apiKey) {
    console.log(`\nChenga sandbox API key (shown once): ${apiKey}\n`);
  }

  const existingSettings = db.prepare("SELECT 1 FROM webhook_settings WHERE id = 1").get();
  if (!existingSettings) {
    db.prepare(
      "INSERT INTO webhook_settings (id, default_url, secret) VALUES (1, ?, ?)"
    ).run(
      options.defaultCallbackUrl ?? config.defaultCallbackUrl,
      crypto.randomBytes(32).toString("hex")
    );
  } else if (options.defaultCallbackUrl ?? config.defaultCallbackUrl) {
    db.prepare("UPDATE webhook_settings SET default_url = ? WHERE id = 1")
      .run(options.defaultCallbackUrl ?? config.defaultCallbackUrl);
  }

  const app = Fastify({ logger: false });
  const delayMs = options.delayMs ?? config.delayMs;
  const dispatcher = new WebhookDispatcher(db, options.webhookOptions);
  const engine = new ScenarioEngine(
    db,
    delayMs,
    dispatcher,
    options.lateWebhookDelayMs ?? config.lateWebhookDelayMs,
    config.chaos
  );
  registerDashboardRoutes(
    app,
    db,
    engine,
    dispatcher,
    delayMs,
    options.lateWebhookDelayMs ?? config.lateWebhookDelayMs,
    config.rules
  );
  registerPaymentRoutes(app, db, engine, config.rules);
  registerWalletRoutes(app, db);
  registerWebhookRoutes(app, db, dispatcher);
  registerTestdataRoutes(app, db);

  app.setNotFoundHandler((_request, reply) => {
    return reply.code(404).send(errorResponse(
      "not_found",
      "The requested route or resource was not found."
    ));
  });

  app.setErrorHandler((error, _request, reply) => {
    const statusCode = getHttpStatus(error);
    const code = statusCode === 404
      ? "not_found"
      : statusCode === 415
        ? "invalid_content_type"
        : statusCode >= 500
          ? "internal_error"
          : "invalid_request";
    const message = statusCode >= 500
      ? "The sandbox could not complete the request."
      : statusCode === 404
        ? "The requested route or resource was not found."
        : statusCode === 415
          ? "Use Content-Type: application/json for JSON request bodies."
          : "The request body or parameters are invalid.";
    return reply.code(statusCode).send(errorResponse(code, message));
  });

  app.addHook("onClose", async () => {
    engine.stop();
  });

  return { app, db, engine, dispatcher, apiKey };
}

function getHttpStatus(error: unknown): number {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const statusCode = (error as { statusCode?: unknown }).statusCode;
    if (typeof statusCode === "number" && statusCode >= 400) {
      return statusCode;
    }
  }
  return 500;
}

async function start(): Promise<void> {
  const config = loadConfig();
  const { app } = buildServer({ config });
  await app.listen({ port: config.port, host: "127.0.0.1" });
  console.log(`Chenga is listening at http://127.0.0.1:${config.port}`);
}

if (process.env.NODE_ENV !== "test") {
  start().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
