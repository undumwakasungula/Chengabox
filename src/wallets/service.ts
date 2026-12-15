import crypto from "node:crypto";
import Database from "better-sqlite3";
import {
  getWallet,
  getWalletForPhone,
  insertWallet,
  updateWallet,
  type WalletRow,
} from "../db/queries.js";
import type { CreateWalletInput, UpdateWalletInput } from "../shapes/wallet.js";
import type { Scenario } from "../scenarios/rules.js";

export function createWalletRecord(
  db: Database.Database,
  input: CreateWalletInput
): WalletRow | undefined {
  return db.transaction(() => {
    if (getWalletForPhone(db, input.phone, input.network)) {
      return undefined;
    }

    const now = new Date().toISOString();
    const wallet: WalletRow = {
      id: `wal_${crypto.randomBytes(12).toString("base64url")}`,
      phone: input.phone,
      network: input.network,
      balance: input.balance,
      daily_limit: input.daily_limit ?? null,
      daily_spent: 0,
      daily_spent_date: today(),
      pin_attempts_remaining: input.pin_attempts_remaining ?? null,
      created_at: now,
      updated_at: now,
    };
    insertWallet(db, wallet);
    return wallet;
  }).immediate();
}

export function updateWalletRecord(
  db: Database.Database,
  id: string,
  changes: UpdateWalletInput
): WalletRow | undefined {
  return db.transaction(() => {
    const wallet = getWallet(db, id);
    if (!wallet) {
      return undefined;
    }

    const updated: WalletRow = {
      ...wallet,
      ...changes,
      updated_at: new Date().toISOString(),
    };
    updateWallet(db, updated);
    return updated;
  }).immediate();
}

export function decideWalletScenario(
  db: Database.Database,
  phone: string,
  network: "airtel" | "tnm",
  amount: number
): Scenario | undefined {
  const wallet = getWalletForPhone(db, phone, network);
  if (!wallet) {
    return undefined;
  }

  const date = today();
  const spentToday = wallet.daily_spent_date === date ? wallet.daily_spent : 0;
  let scenario: Scenario;
  let balance = wallet.balance;
  let dailySpent = spentToday;

  if (amount > wallet.balance) {
    scenario = "insufficient_funds";
  } else if (wallet.daily_limit !== null && spentToday + amount > wallet.daily_limit) {
    scenario = "limit_exceeded";
  } else {
    scenario = "success";
    balance -= amount;
    dailySpent += amount;
  }

  if (scenario === "success" || wallet.daily_spent_date !== date) {
    updateWallet(db, {
      ...wallet,
      balance,
      daily_spent: dailySpent,
      daily_spent_date: date,
      updated_at: new Date().toISOString(),
    });
  }

  return scenario;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
