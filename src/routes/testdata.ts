import type { FastifyInstance } from "fastify";
import Database from "better-sqlite3";
import { z } from "zod";
import { authenticate } from "../auth.js";
import { errorResponse, successResponse } from "../shapes/payment.js";
import { generatePeople, generatePhones, getLocations } from "../testdata/generators.js";

const countQuery = z.string()
  .regex(/^\d+$/)
  .default("10")
  .transform(Number)
  .pipe(z.number().int().min(1).max(100));

const seedQuery = z.string()
  .regex(/^\d+$/)
  .default("42")
  .transform(Number)
  .pipe(z.number().int().min(0).max(4_294_967_295));

const peopleQuerySchema = z.object({
  count: countQuery,
  seed: seedQuery,
}).strict();

const phonesQuerySchema = z.object({
  network: z.enum(["airtel", "tnm"]).optional(),
  count: countQuery,
  seed: seedQuery,
}).strict();

export function registerTestdataRoutes(app: FastifyInstance, db: Database.Database): void {
  app.register(async (api) => {
    api.addHook("preHandler", authenticate(db));

    api.get("/v1/testdata/people", async (request, reply) => {
      const query = peopleQuerySchema.safeParse(request.query);
      if (!query.success) {
        return reply.code(400).send(errorResponse(
          "invalid_query",
          "count must be 1-100 and seed must be an unsigned 32-bit integer."
        ));
      }

      return reply.send(successResponse({
        people: generatePeople(query.data.count, query.data.seed),
        count: query.data.count,
        seed: query.data.seed,
      }));
    });

    api.get("/v1/testdata/phones", async (request, reply) => {
      const query = phonesQuerySchema.safeParse(request.query);
      if (!query.success) {
        return reply.code(400).send(errorResponse(
          "invalid_query",
          "network must be airtel or tnm, count must be 1-100 and seed must be an unsigned 32-bit integer."
        ));
      }

      return reply.send(successResponse({
        phones: generatePhones(query.data.count, query.data.seed, query.data.network),
        count: query.data.count,
        seed: query.data.seed,
      }));
    });

    api.get("/v1/testdata/locations", async (_request, reply) => {
      return reply.send(successResponse(getLocations()));
    });
  });
}
