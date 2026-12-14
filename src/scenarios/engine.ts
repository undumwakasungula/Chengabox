import crypto from "node:crypto";
import Database from "better-sqlite3";
import { scenarioRules, type Scenario } from "./rules.js";
import { getPayment, updatePaymentState, type PaymentRow } from "../db/queries.js";
import { WebhookDispatcher, type PaymentEvent } from "../webhooks/dispatcher.js";

export function decideScenario(amount: number, phone: string): { scenario: Scenario; failureCode: string | null } {
  for (const rule of scenarioRules) {
    const amountMatches = rule.matchesAmount ? rule.matchesAmount(amount) : true;
    const phoneMatches = rule.matchesPhone ? rule.matchesPhone(phone) : true;
    if (amountMatches && phoneMatches) {
      return { scenario: rule.scenario, failureCode: rule.failureCode };
    }
  }
  return { scenario: "success", failureCode: null };
}

export class ScenarioEngine {
  private paymentTimers = new Map<string, NodeJS.Timeout>();
  private lateTimers = new Set<NodeJS.Timeout>();
  private inFlight = new Set<Promise<void>>();

  constructor(
    private db: Database.Database,
    private delayMs: number,
    private webhooks: WebhookDispatcher,
    private lateWebhookDelayMs = 30_000
  ) {}

  schedule(payment: PaymentRow): void {
    if (payment.scenario === "pending") {
      return;
    }

    const timer = setTimeout(() => {
      this.paymentTimers.delete(payment.id);
      this.completeScenario(payment.id).catch((error: unknown) => {
        console.error("Could not complete the payment scenario:", error);
      });
    }, this.delayMs);
    this.paymentTimers.set(payment.id, timer);
  }

  resolve(
    paymentId: string,
    state: Extract<PaymentRow["state"], "success" | "failed" | "cancelled">,
    failureCode: string | null
  ): PaymentRow | undefined {
    const timer = this.paymentTimers.get(paymentId);
    if (timer) {
      clearTimeout(timer);
      this.paymentTimers.delete(paymentId);
    }

    updatePaymentState(this.db, paymentId, state, failureCode);
    const payment = getPayment(this.db, paymentId);
    if (payment) {
      this.deliverForState(payment, false);
    }
    return payment;
  }

  async stop(): Promise<void> {
    for (const timer of this.paymentTimers.values()) {
      clearTimeout(timer);
    }
    for (const timer of this.lateTimers) {
      clearTimeout(timer);
    }
    this.paymentTimers.clear();
    this.lateTimers.clear();
    await Promise.all(this.inFlight);
  }

  private async completeScenario(paymentId: string): Promise<void> {
    const pending = getPayment(this.db, paymentId);
    if (!pending || pending.state !== "pending") {
      return;
    }
    const state = pending.scenario === "expired"
      ? "expired"
      : pending.scenario === "failed" || pending.scenario === "insufficient_funds"
        ? "failed"
        : "success";
    updatePaymentState(this.db, paymentId, state, pending.failure_code);
    const completed = getPayment(this.db, paymentId);
    if (completed) {
      this.deliverForState(completed, true);
    }
  }

  private deliverForState(payment: PaymentRow, automatic: boolean): void {
    const event = eventForState(payment.state);
    if (!event) {
      return;
    }

    if (automatic && payment.scenario === "success_late") {
      const timer = setTimeout(() => {
        this.lateTimers.delete(timer);
        this.track(this.webhooks.dispatch(payment, event));
      }, this.lateWebhookDelayMs);
      this.lateTimers.add(timer);
      return;
    }

    const copies = automatic && payment.scenario === "success_duplicate" ? 2 : 1;
    this.track(this.webhooks.dispatch(payment, event, copies));
  }

  private track(delivery: Promise<unknown>): void {
    let task: Promise<void>;
    task = delivery
      .then(() => undefined)
      .catch((error: unknown) => {
        console.error("Webhook dispatch failed:", error);
      })
      .finally(() => this.inFlight.delete(task));
    this.inFlight.add(task);
  }
}

function eventForState(state: PaymentRow["state"]): PaymentEvent | undefined {
  if (state === "success") {
    return "payment.success";
  }
  if (state === "failed") {
    return "payment.failed";
  }
  if (state === "expired") {
    return "payment.expired";
  }
  return undefined;
}

export function createPaymentId(): string {
  return `pay_${crypto.randomBytes(12).toString("base64url")}`;
}
