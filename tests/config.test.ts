import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "../src/config.js";

const environmentNames = [
  "PORT",
  "SANDBOX_DELAY_MS",
  "SANDBOX_LATE_WEBHOOK_DELAY_MS",
  "SANDBOX_FAILURE_RATE",
  "SANDBOX_DELAY_JITTER_MS",
  "SANDBOX_SEED",
  "DATABASE_PATH",
  "WEBHOOK_DEFAULT_URL",
];
const originalEnvironment = new Map(
  environmentNames.map((name) => [name, process.env[name]])
);
const tempDirs: string[] = [];

function createConfigDirectory(value?: unknown): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "chenga-config-test-"));
  tempDirs.push(directory);
  if (value !== undefined) {
    fs.writeFileSync(
      path.join(directory, "chenga.config.json"),
      typeof value === "string" ? value : JSON.stringify(value)
    );
  }
  return directory;
}

beforeEach(() => {
  for (const name of environmentNames) {
    delete process.env[name];
  }
});

afterEach(() => {
  for (const name of environmentNames) {
    const value = originalEnvironment.get(name);
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
  for (const directory of tempDirs.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe("Chenga configuration", () => {
  it("uses defaults when chenga.config.json is absent", () => {
    const config = loadConfig(createConfigDirectory());
    expect(config.rules).toEqual([]);
    expect(config.delayMs).toBe(3000);
    expect(config.chaos).toEqual({
      failureRate: 0,
      delayJitterMs: 0,
      seed: undefined,
    });
  });

  it("loads ordered rules, delay defaults, and chaos settings", () => {
    const config = loadConfig(createConfigDirectory({
      rules: [
        { when: { network: "tnm", amount_gt: 100000 }, then: "limit_exceeded" },
        { when: { reference_starts_with: "FAIL-" }, then: "failed" },
      ],
      defaults: { delay_ms: 2500 },
      failure_rate: 0.1,
      delay_jitter_ms: 700,
      seed: 42,
    }));

    expect(config.rules).toHaveLength(2);
    expect(config.delayMs).toBe(2500);
    expect(config.chaos).toEqual({
      failureRate: 0.1,
      delayJitterMs: 700,
      seed: 42,
    });
  });

  it("lets environment variables override file values", () => {
    const directory = createConfigDirectory({
      defaults: { delay_ms: 2500 },
      failure_rate: 0.1,
      delay_jitter_ms: 500,
      seed: 42,
    });
    process.env.SANDBOX_DELAY_MS = "4000";
    process.env.SANDBOX_FAILURE_RATE = "0.5";
    process.env.SANDBOX_DELAY_JITTER_MS = "800";
    process.env.SANDBOX_SEED = "10";

    const config = loadConfig(directory);
    expect(config.delayMs).toBe(4000);
    expect(config.chaos).toEqual({
      failureRate: 0.5,
      delayJitterMs: 800,
      seed: 10,
    });
  });

  it("reports malformed files, invalid rules, and invalid chaos values", () => {
    expect(() => loadConfig(createConfigDirectory("{")))
      .toThrow(/Invalid JSON in .*chenga\.config\.json/);
    expect(() => loadConfig(createConfigDirectory({
      rules: [{ when: { network: "mtn" }, then: "not_a_scenario" }],
    }))).toThrow(/rules\.0\.when\.network/);

    process.env.SANDBOX_FAILURE_RATE = "1.5";
    expect(() => loadConfig(createConfigDirectory()))
      .toThrow("SANDBOX_FAILURE_RATE must be a number from 0 to 1.");
  });

  it("accepts and defaults the late webhook delay", () => {
    process.env.SANDBOX_LATE_WEBHOOK_DELAY_MS = "1250";
    expect(loadConfig(createConfigDirectory()).lateWebhookDelayMs).toBe(1250);

    process.env.SANDBOX_LATE_WEBHOOK_DELAY_MS = "-1";
    expect(loadConfig(createConfigDirectory()).lateWebhookDelayMs).toBe(30_000);
  });
});
