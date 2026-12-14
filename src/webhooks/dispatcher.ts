import crypto from "node:crypto";
import Database from "better-sqlite3";
import { getLatestWebhookAttempt, getPayment, getWebhookDelivery, getWebhookSettings, insertWebhookDelivery, updateWebhookDeliveryResult, type WebhookDeliveryRow } from "../db/queries.js";
import type { PaymentRow } from "../db/queries.js";
import { retryWithBackoff } from "./retry.js";
import { signPayload } from "./signing.js";

export interface WebhookDispatcherOptions {
  retryDelaysMs?: number[];
  timeoutMs?: number;
}

export type PaymentEvent = "payment.success" | "payment.failed" | "payment.expired";

export class WebhookDispatcher {
  private retryDelaysMs: number[];
  private timeoutMs: number;

  constructor(
    private db: Database.Database,
    options: WebhookDispatcherOptions = {}
  ) {
    this.retryDelaysMs = options.retryDelaysMs ?? [2000, 5000];
    this.timeoutMs = options.timeoutMs ?? 5000;
  }

  async dispatch(
    payment: PaymentRow,
    event: PaymentEvent,
    copies = 1
  ): Promise<WebhookDeliveryRow[]> {
    const settings = getWebhookSettings(this.db);
    const targetUrl = payment.callback_url ?? settings?.default_url ?? null;
    const payload = JSON.stringify({
      id: `evt_${crypto.randomBytes(12).toString("base64url")}`,
      event,
      sandbox: true,
      created_at: new Date().toISOString(),
      data: {
        id: payment.id,
        amount: payment.amount,
        currency: payment.currency,
        phone: payment.phone,
        network: payment.network,
        reference: payment.reference,
        state: payment.state,
        failure_code: payment.failure_code,
      },
    });

    const deliveries: WebhookDeliveryRow[] = [];
    for (let copy = 0; copy < copies; copy += 1) {
      deliveries.push(...await this.deliverPayload(
        payment.id,
        event,
        payload,
        targetUrl,
        settings?.secret ?? ""
      ));
    }
    return deliveries;
  }

  async replay(deliveryId: string): Promise<WebhookDeliveryRow[] | undefined> {
    const original = getWebhookDelivery(this.db, deliveryId);
    if (!original) {
      return undefined;
    }
    const payment = getPayment(this.db, original.payment_id);
    if (!payment) {
      return undefined;
    }
    const settings = getWebhookSettings(this.db);
    const targetUrl = payment.callback_url ?? settings?.default_url ?? null;
    return this.deliverPayload(
      original.payment_id,
      original.event as PaymentEvent,
      original.payload,
      targetUrl,
      settings?.secret ?? ""
    );
  }

  private async deliverPayload(
    paymentId: string,
    event: PaymentEvent,
    payload: string,
    targetUrl: string | null,
    secret: string
  ): Promise<WebhookDeliveryRow[]> {
    const recorded: WebhookDeliveryRow[] = [];
    let attempt = getLatestWebhookAttempt(this.db, paymentId, event);

    if (!targetUrl) {
      return [this.recordFailure(paymentId, event, payload, ++attempt, "No callback URL is configured.")];
    }

    await retryWithBackoff(async () => {
      attempt += 1;
      const delivery = this.createAttempt(paymentId, event, payload, attempt);
      recorded.push(delivery);

      try {
        const url = new URL(targetUrl);
        if (!isAllowedLocalUrl(url)) {
          throw new Error("Webhook delivery is restricted to localhost URLs in this offline sandbox.");
        }

        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Sandbox-Signature": signPayload(payload, secret),
          },
          body: payload,
          redirect: "error",
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        await response.body?.cancel();
        updateWebhookDeliveryResult(this.db, delivery.id, response.status, null);
        delivery.response_code = response.status;
        return response.ok;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        updateWebhookDeliveryResult(this.db, delivery.id, null, message);
        delivery.error = message;
        return false;
      }
    }, this.retryDelaysMs);

    return recorded;
  }

  private recordFailure(
    paymentId: string,
    event: PaymentEvent,
    payload: string,
    attempt: number,
    message: string
  ): WebhookDeliveryRow {
    const delivery = this.createAttempt(paymentId, event, payload, attempt);
    updateWebhookDeliveryResult(this.db, delivery.id, null, message);
    delivery.error = message;
    return delivery;
  }

  private createAttempt(
    paymentId: string,
    event: PaymentEvent,
    payload: string,
    attempt: number
  ): WebhookDeliveryRow {
    const delivery: WebhookDeliveryRow = {
      id: `whd_${crypto.randomBytes(12).toString("base64url")}`,
      payment_id: paymentId,
      event,
      payload,
      attempt,
      response_code: null,
      error: null,
      created_at: new Date().toISOString(),
    };
    insertWebhookDelivery(this.db, delivery);
    return delivery;
  }
}

function isAllowedLocalUrl(url: URL): boolean {
  return (url.protocol === "http:" || url.protocol === "https:")
    && !url.username
    && !url.password
    && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}
