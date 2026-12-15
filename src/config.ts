export interface Config {
  port: number;
  delayMs: number;
  lateWebhookDelayMs: number;
  dbPath: string;
  defaultCallbackUrl: string | null;
}

export function loadConfig(): Config {
  const delayMs = Number(process.env.SANDBOX_DELAY_MS ?? 3000);
  const lateWebhookDelayMs = Number(process.env.SANDBOX_LATE_WEBHOOK_DELAY_MS ?? 30_000);
  const port = Number(process.env.PORT ?? 3000);

  return {
    port: Number.isInteger(port) && port > 0 ? port : 3000,
    delayMs: Number.isInteger(delayMs) && delayMs >= 0 ? delayMs : 3000,
    lateWebhookDelayMs: Number.isInteger(lateWebhookDelayMs) && lateWebhookDelayMs >= 0
      ? lateWebhookDelayMs
      : 30_000,
    dbPath: process.env.DATABASE_PATH ?? "./data/sandbox.db",
    defaultCallbackUrl: process.env.WEBHOOK_DEFAULT_URL || null,
  };
}
