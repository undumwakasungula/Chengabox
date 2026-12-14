import type { FastifyInstance } from "fastify";
import Database from "better-sqlite3";
import { z } from "zod";
import { authenticate } from "../auth.js";
import { listWebhookDeliveries } from "../db/queries.js";
import { errorResponse, successResponse } from "../shapes/payment.js";
import { WebhookDispatcher } from "../webhooks/dispatcher.js";

const deliveryListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();

export function registerWebhookRoutes(
  app: FastifyInstance,
  db: Database.Database,
  dispatcher: WebhookDispatcher
): void {
  app.register(async (api) => {
    api.addHook("preHandler", authenticate(db));

    api.get("/v1/webhooks/deliveries", async (request, reply) => {
      const query = deliveryListQuerySchema.safeParse(request.query);
      if (!query.success) {
        return reply.code(400).send(errorResponse(
          "invalid_query",
          "limit must be an integer from 1 to 100 and offset must be a non-negative integer."
        ));
      }
      const deliveries = listWebhookDeliveries(db, query.data.limit, query.data.offset);
      return reply.send(successResponse({
        deliveries,
        pagination: query.data,
      }));
    });

    api.post("/v1/webhooks/deliveries/:id/replay", async (request, reply) => {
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
  });
}
