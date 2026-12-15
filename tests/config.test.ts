import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

const originalLateWebhookDelay = process.env.SANDBOX_LATE_WEBHOOK_DELAY_MS;

afterEach(() => {
  if (originalLateWebhookDelay === undefined) {
    delete process.env.SANDBOX_LATE_WEBHOOK_DELAY_MS;
  } else {
    process.env.SANDBOX_LATE_WEBHOOK_DELAY_MS = originalLateWebhookDelay;
  }
});

describe("late webhook delay configuration", () => {
  it("accepts a non-negative integer delay", () => {
    process.env.SANDBOX_LATE_WEBHOOK_DELAY_MS = "1250";
    expect(loadConfig().lateWebhookDelayMs).toBe(1250);
  });

  it("uses the default for invalid delay values", () => {
    process.env.SANDBOX_LATE_WEBHOOK_DELAY_MS = "-1";
    expect(loadConfig().lateWebhookDelayMs).toBe(30_000);
  });
});
