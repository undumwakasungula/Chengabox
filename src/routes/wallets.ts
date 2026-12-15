import type { FastifyInstance } from "fastify";
import Database from "better-sqlite3";
import { authenticate } from "../auth.js";
import { deleteWallet, getWallet, listWallets } from "../db/queries.js";
import { errorResponse, isPlausibleMalawiPhone, successResponse } from "../shapes/payment.js";
import {
  createWalletSchema,
  updateWalletSchema,
  walletResponse,
} from "../shapes/wallet.js";
import { createWalletRecord, updateWalletRecord } from "../wallets/service.js";

export function registerWalletRoutes(app: FastifyInstance, db: Database.Database): void {
  app.register(async (api) => {
    api.addHook("preHandler", authenticate(db));

    api.post("/v1/wallets", async (request, reply) => {
      const body = createWalletSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send(errorResponse(
          "invalid_wallet",
          "Provide a phone, network, non-negative integer balance, and optional non-negative limits."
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

    api.get("/v1/wallets", async (_request, reply) => {
      return reply.send(successResponse({
        wallets: listWallets(db).map(walletResponse),
      }));
    });

    api.get("/v1/wallets/:id", async (request, reply) => {
      const { id } = request.params as { id: string };
      const wallet = getWallet(db, id);
      if (!wallet) {
        return reply.code(404).send(errorResponse("not_found", "Wallet was not found."));
      }
      return reply.send(successResponse({ wallet: walletResponse(wallet) }));
    });

    api.patch("/v1/wallets/:id", async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateWalletSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send(errorResponse(
          "invalid_wallet",
          "Provide at least one of balance, daily_limit, or pin_attempts_remaining using non-negative integers."
        ));
      }

      const wallet = updateWalletRecord(db, id, body.data);
      if (!wallet) {
        return reply.code(404).send(errorResponse("not_found", "Wallet was not found."));
      }
      return reply.send(successResponse({ wallet: walletResponse(wallet) }));
    });

    api.delete("/v1/wallets/:id", async (request, reply) => {
      const { id } = request.params as { id: string };
      if (!deleteWallet(db, id)) {
        return reply.code(404).send(errorResponse("not_found", "Wallet was not found."));
      }
      return reply.send(successResponse({ deleted: true }));
    });
  });
}
