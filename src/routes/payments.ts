import type { FastifyInstance } from "fastify";
import { z } from "zod";
import Database from "better-sqlite3";
import { authenticate } from "../auth.js";
import {
  createPaymentSchema,
  errorResponse,
  isPlausibleMalawiPhone,
  successResponse,
} from "../shapes/payment.js";
import { createPayment, getPayment, listPayments } from "../db/queries.js";
import { createPaymentId, decideScenario, ScenarioEngine } from "../scenarios/engine.js";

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
  engine: ScenarioEngine
): void {
  app.register(async (api) => {
    api.addHook("preHandler", authenticate(db));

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

      const now = new Date().toISOString();
      const decided = decideScenario(body.data.amount, body.data.phone);
      const payment = {
        id: createPaymentId(),
        amount: body.data.amount,
        currency: body.data.currency,
        phone: body.data.phone,
        network: body.data.network,
        reference: body.data.reference,
        state: "pending" as const,
        scenario: decided.scenario,
        failure_code: decided.failureCode,
        callback_url: body.data.callback_url ?? null,
        created_at: now,
        updated_at: now,
      };
      createPayment(db, payment);
      engine.schedule(payment);

      return reply.code(201).send(successResponse({
        id: payment.id,
        amount: payment.amount,
        currency: payment.currency,
        phone: payment.phone,
        network: payment.network,
        reference: payment.reference,
        state: "pending",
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

function firstMissingPaymentField(body: unknown): string | undefined {
  const required = ["amount", "currency", "phone", "network", "reference"];
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return "Payment body must be a JSON object with all required fields.";
  }
  const record = body as Record<string, unknown>;
  const missing = required.find((field) => !(field in record));
  return missing ? `Required field '${missing}' is missing.` : undefined;
}
