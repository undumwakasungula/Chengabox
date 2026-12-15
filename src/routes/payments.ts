import type { FastifyInstance } from "fastify";
import { z } from "zod";
import Database from "better-sqlite3";
import { authenticate } from "../auth.js";
import {
  createPaymentSchema,
  errorResponse,
  isPlausibleMalawiPhone,
  successResponse,
  type CreatePaymentInput,
} from "../shapes/payment.js";
import { createPayment, getPayment, listPayments } from "../db/queries.js";
import { createPaymentId, ScenarioEngine } from "../scenarios/engine.js";
import {
  decideScenario,
  getScenarioDefinition,
  isScenario,
  scenarioCatalogue,
  type Scenario,
  type ScenarioRule,
  findMatchingScenarioRule,
} from "../scenarios/rules.js";
import { decideWalletScenario } from "../wallets/service.js";

const paymentListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();

const resolvePaymentSchema = z.object({
  state: z.enum(["success", "failed", "cancelled"]),
  failure_code: z.string().optional(),
}).strict();

export function registerPaymentRoutes(
  app: FastifyInstance,
  db: Database.Database,
  engine: ScenarioEngine,
  rules: ScenarioRule[] = []
): void {
  app.register(async (api) => {
    api.addHook("preHandler", authenticate(db));

    api.get("/v1/scenarios", async (_request, reply) => {
      return reply.send(successResponse({ scenarios: scenarioCatalogue }));
    });

    api.post("/v1/payments", async (request, reply) => {
      const body = createPaymentSchema.safeParse(request.body);
      if (!body.success) {
        const missing = firstMissingPaymentField(request.body);
        if (missing) {
          return reply.code(400).send(errorResponse("missing_field", missing));
        }
        const field = body.error.issues[0]?.path[0];
        if (field === "phone") {
          return reply.code(400).send(errorResponse(
            "invalid_phone",
            "Phone number is not a valid Malawian number."
          ));
        }
        if (field === "amount") {
          return reply.code(400).send(errorResponse(
            "invalid_amount",
            "Amount must be a positive integer in MWK."
          ));
        }
        if (field === "callback_url") {
          return reply.code(400).send(errorResponse(
            "invalid_callback_url",
            "callback_url must be a valid URL."
          ));
        }
        if (field === "reference") {
          return reply.code(400).send(errorResponse(
            "missing_field",
            "Reference must be a non-empty string."
          ));
        }
        if (field === "currency") {
          return reply.code(400).send(errorResponse(
            "missing_field",
            "Currency must be MWK."
          ));
        }
        if (field === "network") {
          return reply.code(400).send(errorResponse(
            "missing_field",
            "Network must be either airtel or tnm."
          ));
        }
        return reply.code(400).send(errorResponse(
          "missing_field",
          "Required payment fields are missing or invalid."
        ));
      }

      if (!isPlausibleMalawiPhone(body.data.phone)) {
        return reply.code(400).send(errorResponse(
          "invalid_phone",
          "Phone number is not a valid Malawian number."
        ));
      }

      const selected = selectScenario(
        body.data.sandbox?.scenario,
        request.headers["x-chenga-scenario"],
        body.data.amount,
        body.data.phone
      );
      if (!selected.scenario) {
        return reply.code(400).send(errorResponse(
          "invalid_scenario",
          selected.message
        ));
      }

      const hasExplicitScenario = body.data.sandbox?.scenario !== undefined
        || request.headers["x-chenga-scenario"] !== undefined;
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
        state: "pending",
        scenario: payment.scenario,
        created_at: payment.created_at,
      }));
    });

    api.get("/v1/payments/:id", async (request, reply) => {
      const { id } = request.params as { id: string };
      const payment = getPayment(db, id);
      if (!payment) {
        return reply.code(404).send(errorResponse("not_found", "Payment was not found."));
      }
      return reply.send(successResponse({
        id: payment.id,
        amount: payment.amount,
        currency: payment.currency,
        phone: payment.phone,
        network: payment.network,
        reference: payment.reference,
        state: payment.state,
        scenario: payment.scenario,
        failure_code: payment.failure_code,
        created_at: payment.created_at,
        updated_at: payment.updated_at,
      }));
    });

    api.get("/v1/payments", async (request, reply) => {
      const query = paymentListQuerySchema.safeParse(request.query);
      if (!query.success) {
        return reply.code(400).send(errorResponse(
          "invalid_query",
          "limit must be an integer from 1 to 100 and offset must be a non-negative integer."
        ));
      }

      const payments = listPayments(db, query.data.limit, query.data.offset).map((payment) => ({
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
      return reply.send(successResponse({
        payments,
        pagination: query.data,
      }));
    });

    api.post("/v1/payments/:id/resolve", async (request, reply) => {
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

      const body = resolvePaymentSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send(errorResponse(
          "invalid_state",
          "Resolve state must be success, failed or cancelled."
        ));
      }

      const failureCode = body.data.state === "failed"
        ? body.data.failure_code ?? "payment_failed"
        : null;
      const updated = engine.resolve(payment.id, body.data.state, failureCode);
      return reply.send(successResponse(updated));
    });
  });
}

export function selectScenario(
  bodyScenario: unknown,
  headerScenario: unknown,
  amount: number,
  phone: string
): { scenario: Scenario; message?: never } | { scenario?: never; message: string } {
  const validNames = scenarioCatalogue.map((scenario) => scenario.name).join(", ");
  if (bodyScenario !== undefined) {
    return isScenario(bodyScenario)
      ? { scenario: bodyScenario }
      : { message: `Unknown scenario. Choose one of: ${validNames}.` };
  }
  if (headerScenario !== undefined) {
    return isScenario(headerScenario)
      ? { scenario: headerScenario }
      : { message: `Unknown X-Chenga-Scenario value. Choose one of: ${validNames}.` };
  }
  return { scenario: decideScenario(amount, phone) };
}

export function createSandboxPayment(
  db: Database.Database,
  engine: ScenarioEngine,
  input: CreatePaymentInput,
  scenario: Scenario,
  delayMs?: number,
  useWallet = false
) {
  const payment = db.transaction(() => {
    const selectedScenario = useWallet && input.amount !== 13
      ? engine.shouldFailAutomatically()
        ? "failed"
        : decideWalletScenario(db, input.phone, input.network, input.amount) ?? scenario
      : scenario;
    const now = new Date().toISOString();
    const record = {
      id: createPaymentId(),
      amount: input.amount,
      currency: input.currency,
      phone: input.phone,
      network: input.network,
      reference: input.reference,
      state: "pending" as const,
      scenario: selectedScenario,
      failure_code: getScenarioDefinition(selectedScenario).failure_code,
      callback_url: input.callback_url ?? null,
      created_at: now,
      updated_at: now,
    };
    createPayment(db, record);
    return record;
  }).immediate();
  engine.schedule(payment, delayMs);
  return payment;
}

function firstMissingPaymentField(body: unknown): string | undefined {
  const required = ["amount", "currency", "phone", "network", "reference"];
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return "Payment body must be a JSON object with all required fields.";
  }
  const record = body as Record<string, unknown>;
  const missing = required.find((field) => !(field in record));
  return missing ? `Required field '${missing}' is missing.` : undefined;
}
