import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { isScenario, type ScenarioRule } from "./scenarios/rules.js";

const ruleConditionsSchema = z.object({
  network: z.enum(["airtel", "tnm"]).optional(),
  amount_gt: z.number().int().nonnegative().optional(),
  amount_lt: z.number().int().nonnegative().optional(),
  amount_eq: z.number().int().nonnegative().optional(),
  reference_starts_with: z.string().min(1).optional(),
  phone_ends_with: z.string().min(1).optional(),
  phone_starts_with: z.string().min(1).optional(),
}).strict().refine((conditions) => Object.keys(conditions).length > 0, {
  message: "Add at least one condition to each rule.",
});

const scenarioRuleSchema = z.object({
  when: ruleConditionsSchema,
  then: z.custom<ScenarioRule["then"]>(
    (value): value is ScenarioRule["then"] => isScenario(value),
    {
      message: "Choose a valid scenario name.",
    }
  ),
}).strict();

const configFileSchema = z.object({
  rules: z.array(scenarioRuleSchema).optional(),
  defaults: z.object({
    delay_ms: z.number().int().nonnegative().optional(),
  }).strict().optional(),
  failure_rate: z.number().min(0).max(1).optional(),
  delay_jitter_ms: z.number().int().nonnegative().optional(),
  seed: z.number().int().optional(),
}).strict();

type ConfigFile = z.infer<typeof configFileSchema>;

export interface ChaosConfig {
  failureRate: number;
  delayJitterMs: number;
  seed?: number;
}

export interface Config {
  port: number;
  delayMs: number;
  lateWebhookDelayMs: number;
  dbPath: string;
  defaultCallbackUrl: string | null;
  rules: ScenarioRule[];
  chaos: ChaosConfig;
}

export function loadConfig(directory = process.cwd()): Config {
  const fileConfig = readConfigFile(directory);
  const configuredDelay = fileConfig.defaults?.delay_ms ?? 3000;
  const configuredLateDelay = Number(process.env.SANDBOX_LATE_WEBHOOK_DELAY_MS ?? 30_000);
  const configuredPort = Number(process.env.PORT ?? 3000);
  const configuredDelayMs = Number(process.env.SANDBOX_DELAY_MS ?? configuredDelay);
  const failureRate = readEnvironmentNumber(
    "SANDBOX_FAILURE_RATE",
    fileConfig.failure_rate ?? 0,
    z.number().min(0).max(1),
    "must be a number from 0 to 1"
  );
  const delayJitterMs = readEnvironmentNumber(
    "SANDBOX_DELAY_JITTER_MS",
    fileConfig.delay_jitter_ms ?? 0,
    z.number().int().nonnegative(),
    "must be a non-negative integer"
  );
  const seed = readEnvironmentSeed(fileConfig.seed);

  return {
    port: Number.isInteger(configuredPort) && configuredPort > 0 ? configuredPort : 3000,
    delayMs: Number.isInteger(configuredDelayMs) && configuredDelayMs >= 0
      ? configuredDelayMs
      : configuredDelay,
    lateWebhookDelayMs: Number.isInteger(configuredLateDelay) && configuredLateDelay >= 0
      ? configuredLateDelay
      : 30_000,
    dbPath: process.env.DATABASE_PATH ?? "./data/sandbox.db",
    defaultCallbackUrl: process.env.WEBHOOK_DEFAULT_URL || null,
    rules: fileConfig.rules ?? [],
    chaos: { failureRate, delayJitterMs, seed },
  };
}

function readConfigFile(directory: string): ConfigFile {
  const filename = path.join(directory, "chenga.config.json");
  let contents: string;
  try {
    contents = fs.readFileSync(filename, "utf8");
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) {
      return {};
    }
    throw new Error(`Could not read ${filename}: ${errorMessage(error)}`);
  }

  let value: unknown;
  try {
    value = JSON.parse(contents);
  } catch (error) {
    throw new Error(`Invalid JSON in ${filename}: ${errorMessage(error)}`);
  }

  const parsed = configFileSchema.safeParse(value);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => {
      const location = issue.path.length > 0 ? issue.path.join(".") : "config";
      return `${location}: ${issue.message}`;
    }).join("; ");
    throw new Error(`Invalid ${filename}: ${details}`);
  }
  return parsed.data;
}

function readEnvironmentNumber(
  name: string,
  fallback: number,
  schema: z.ZodType<number>,
  expectation: string
): number {
  const raw = process.env[name];
  if (raw === undefined || raw.length === 0) {
    return fallback;
  }
  const parsed = schema.safeParse(Number(raw));
  if (!parsed.success) {
    throw new Error(`${name} ${expectation}.`);
  }
  return parsed.data;
}

function readEnvironmentSeed(fallback: number | undefined): number | undefined {
  const raw = process.env.SANDBOX_SEED;
  if (raw === undefined || raw.length === 0) {
    return fallback;
  }
  const parsed = z.number().int().safeParse(Number(raw));
  if (!parsed.success) {
    throw new Error("SANDBOX_SEED must be an integer.");
  }
  return parsed.data;
}

function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === code;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
