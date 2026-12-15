import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export function openDatabase(dbPath: string): Database.Database {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      key_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL,
      phone TEXT NOT NULL,
      network TEXT NOT NULL,
      reference TEXT NOT NULL,
      state TEXT NOT NULL,
      scenario TEXT NOT NULL,
      failure_code TEXT,
      callback_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallets (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL,
      network TEXT NOT NULL,
      balance INTEGER NOT NULL CHECK (balance >= 0),
      daily_limit INTEGER CHECK (daily_limit IS NULL OR daily_limit >= 0),
      daily_spent INTEGER NOT NULL DEFAULT 0 CHECK (daily_spent >= 0),
      daily_spent_date TEXT NOT NULL,
      pin_attempts_remaining INTEGER
        CHECK (pin_attempts_remaining IS NULL OR pin_attempts_remaining >= 0),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (phone, network)
    );

    CREATE TABLE IF NOT EXISTS webhook_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      default_url TEXT,
      secret TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webhook_deliveries (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL,
      event TEXT NOT NULL,
      payload TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      response_code INTEGER,
      error TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (payment_id) REFERENCES payments(id)
    );
  `);

  return db;
}
