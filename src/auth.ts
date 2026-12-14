import crypto from "node:crypto";
import Database from "better-sqlite3";
import type { FastifyReply, FastifyRequest } from "fastify";
import { errorResponse } from "./shapes/payment.js";

export function hashKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

export function generateApiKey(db: Database.Database, testKey?: string): string {
  const existing = db.prepare("SELECT key_hash FROM api_keys LIMIT 1").get();
  if (existing) {
    return "";
  }

  const key = testKey ?? createApiKey();
  storeApiKey(db, key);
  return key;
}

export function rotateApiKey(db: Database.Database): string {
  const existing = db.prepare("SELECT 1 FROM api_keys LIMIT 1").get();
  if (!existing) {
    throw new Error("No API key exists to rotate.");
  }

  const key = createApiKey();
  db.transaction(() => {
    db.prepare("DELETE FROM api_keys").run();
    storeApiKey(db, key);
  })();
  return key;
}

function createApiKey(): string {
  return `sk_test_${crypto.randomBytes(24).toString("base64url")}`;
}

function storeApiKey(db: Database.Database, key: string): void {
  db.prepare(
    "INSERT INTO api_keys (id, key_hash, created_at) VALUES (?, ?, ?)"
  ).run(`key_${crypto.randomBytes(8).toString("hex")}`, hashKey(key), new Date().toISOString());
}

export function authenticate(db: Database.Database) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      return reply.code(401).send(errorResponse(
        "unauthorized",
        "Provide an API key with Authorization: Bearer sk_test_..."
      ));
    }

    const key = header.slice("Bearer ".length);
    const row = db.prepare("SELECT 1 FROM api_keys WHERE key_hash = ?").get(hashKey(key));
    if (!row) {
      return reply.code(401).send(errorResponse(
        "unauthorized",
        "The provided API key is not valid."
      ));
    }
  };
}
