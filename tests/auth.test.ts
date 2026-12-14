import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { generateApiKey, hashKey, rotateApiKey } from "../src/auth.js";

const databases: Database.Database[] = [];

function createDatabase(): Database.Database {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE api_keys (
      id TEXT PRIMARY KEY,
      key_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
    CREATE TABLE payments (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL
    );
  `);
  databases.push(db);
  return db;
}

afterEach(() => {
  for (const db of databases.splice(0)) {
    db.close();
  }
});

describe("API key rotation", () => {
  it("replaces the key without deleting sandbox data", () => {
    const db = createDatabase();
    const oldKey = generateApiKey(db, "sk_test_original");
    db.prepare("INSERT INTO payments (id, reference) VALUES (?, ?)").run("pay_1", "order_1");

    const newKey = rotateApiKey(db);
    const keyRows = db.prepare("SELECT key_hash FROM api_keys").all() as Array<{ key_hash: string }>;

    expect(newKey).not.toBe(oldKey);
    expect(keyRows).toEqual([{ key_hash: hashKey(newKey) }]);
    expect(keyRows).not.toContainEqual({ key_hash: hashKey(oldKey) });
    expect(db.prepare("SELECT id, reference FROM payments").all()).toEqual([
      { id: "pay_1", reference: "order_1" },
    ]);
  });

  it("refuses to rotate when no key has been generated", () => {
    expect(() => rotateApiKey(createDatabase())).toThrow("No API key exists to rotate.");
  });
});
