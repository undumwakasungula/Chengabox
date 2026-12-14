#!/usr/bin/env node
import fs from "node:fs";
import Database from "better-sqlite3";
import { loadConfig } from "../dist/config.js";
import { rotateApiKey } from "../dist/auth.js";

const command = process.argv[2];

if (command === "reset-api-key") {
  const { dbPath } = loadConfig();
  if (!fs.existsSync(dbPath)) {
    console.error(`No Chenga database found at "${dbPath}". Run this from the same directory as Chenga.`);
    process.exitCode = 1;
  } else {
    const db = new Database(dbPath);
    try {
      const hasKeyTable = db.prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'api_keys'"
      ).get();
      if (!hasKeyTable) {
        console.error(`No Chenga database found at "${dbPath}". Run this from the same directory as Chenga.`);
        process.exitCode = 1;
      } else {
        console.log(`New Chenga sandbox API key: ${rotateApiKey(db)}`);
      }
    } finally {
      db.close();
    }
  }
} else if (!command) {
  await import("../dist/server.js");
} else if (command === "--help" || command === "-h") {
  console.log("Usage: chenga [reset-api-key]");
} else {
  console.error(`Unknown command: ${command}`);
  console.error("Run `chenga --help` for usage.");
  process.exitCode = 1;
}
