import Database from "better-sqlite3";
import type { Scenario } from "../scenarios/rules.js";

export interface PaymentRow {
  id: string;
  amount: number;
  currency: string;
  phone: string;
  network: string;
  reference: string;
  state: "created" | "pending" | "success" | "failed" | "expired" | "cancelled";
  scenario: Scenario;
  failure_code: string | null;
  callback_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookDeliveryRow {
  id: string;
  payment_id: string;
  event: string;
  payload: string;
  attempt: number;
  response_code: number | null;
  error: string | null;
  created_at: string;
}

export interface WebhookSettingsRow {
  id: number;
  default_url: string | null;
  secret: string;
}

export function createPayment(db: Database.Database, payment: PaymentRow): void {
  db.prepare(`
    INSERT INTO payments (
      id, amount, currency, phone, network, reference, state, scenario,
      failure_code, callback_url, created_at, updated_at
    ) VALUES (
      @id, @amount, @currency, @phone, @network, @reference, @state, @scenario,
      @failure_code, @callback_url, @created_at, @updated_at
    )
  `).run(payment);
}

export function getPayment(db: Database.Database, id: string): PaymentRow | undefined {
  return db.prepare("SELECT * FROM payments WHERE id = ?").get(id) as PaymentRow | undefined;
}

export function listPayments(db: Database.Database, limit: number, offset: number): PaymentRow[] {
  return db.prepare(
    "SELECT * FROM payments ORDER BY created_at DESC LIMIT ? OFFSET ?"
  ).all(limit, offset) as PaymentRow[];
}

export function updatePaymentState(
  db: Database.Database,
  id: string,
  state: PaymentRow["state"],
  failureCode: string | null
): void {
  db.prepare(
    "UPDATE payments SET state = ?, failure_code = ?, updated_at = ? WHERE id = ?"
  ).run(state, failureCode, new Date().toISOString(), id);
}

export function getWebhookSettings(db: Database.Database): WebhookSettingsRow | undefined {
  return db.prepare("SELECT * FROM webhook_settings WHERE id = 1").get() as WebhookSettingsRow | undefined;
}

export function insertWebhookDelivery(db: Database.Database, delivery: WebhookDeliveryRow): void {
  db.prepare(`
    INSERT INTO webhook_deliveries (
      id, payment_id, event, payload, attempt, response_code, error, created_at
    ) VALUES (
      @id, @payment_id, @event, @payload, @attempt, @response_code, @error, @created_at
    )
  `).run(delivery);
}

export function updateWebhookDeliveryResult(
  db: Database.Database,
  id: string,
  responseCode: number | null,
  error: string | null
): void {
  db.prepare(
    "UPDATE webhook_deliveries SET response_code = ?, error = ? WHERE id = ?"
  ).run(responseCode, error, id);
}

export function getWebhookDelivery(
  db: Database.Database,
  id: string
): WebhookDeliveryRow | undefined {
  return db.prepare("SELECT * FROM webhook_deliveries WHERE id = ?").get(id) as WebhookDeliveryRow | undefined;
}

export function listWebhookDeliveries(
  db: Database.Database,
  limit: number,
  offset: number
): WebhookDeliveryRow[] {
  return db.prepare(
    "SELECT * FROM webhook_deliveries ORDER BY created_at DESC LIMIT ? OFFSET ?"
  ).all(limit, offset) as WebhookDeliveryRow[];
}

export function getLatestWebhookAttempt(
  db: Database.Database,
  paymentId: string,
  event: string
): number {
  const row = db.prepare(
    "SELECT MAX(attempt) AS attempt FROM webhook_deliveries WHERE payment_id = ? AND event = ?"
  ).get(paymentId, event) as { attempt: number | null };
  return row.attempt ?? 0;
}
