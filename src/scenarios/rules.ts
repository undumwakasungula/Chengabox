export const scenarioCatalogue = [
  {
    name: "success",
    description: "The payment succeeds.",
    resulting_state: "success",
    failure_code: null,
    affects_webhooks: true,
  },
  {
    name: "failed",
    description: "The payment fails for a generic reason.",
    resulting_state: "failed",
    failure_code: "payment_failed",
    affects_webhooks: true,
  },
  {
    name: "pending_manual",
    description: "The payment stays pending until it is resolved manually.",
    resulting_state: "pending",
    failure_code: null,
    affects_webhooks: true,
  },
  {
    name: "timeout",
    description: "The payment expires after its delay.",
    resulting_state: "expired",
    failure_code: "payment_expired",
    affects_webhooks: true,
  },
  {
    name: "insufficient_funds",
    description: "The payment fails because the wallet has insufficient funds.",
    resulting_state: "failed",
    failure_code: "insufficient_funds",
    affects_webhooks: true,
  },
  {
    name: "wrong_pin",
    description: "The payment fails because the PIN is incorrect.",
    resulting_state: "failed",
    failure_code: "wrong_pin",
    affects_webhooks: true,
  },
  {
    name: "user_cancelled",
    description: "The user cancels the payment.",
    resulting_state: "failed",
    failure_code: "user_cancelled",
    affects_webhooks: true,
  },
  {
    name: "limit_exceeded",
    description: "The payment exceeds a daily or per-transaction limit.",
    resulting_state: "failed",
    failure_code: "limit_exceeded",
    affects_webhooks: true,
  },
  {
    name: "below_minimum",
    description: "The payment is below the provider's minimum amount.",
    resulting_state: "failed",
    failure_code: "below_minimum",
    affects_webhooks: true,
  },
  {
    name: "above_maximum",
    description: "The payment is above the provider's maximum amount.",
    resulting_state: "failed",
    failure_code: "above_maximum",
    affects_webhooks: true,
  },
  {
    name: "network_unavailable",
    description: "Payment creation returns a 503 network error.",
    resulting_state: "request_error",
    failure_code: "network_unavailable",
    affects_webhooks: false,
  },
  {
    name: "server_error",
    description: "Payment creation returns a 500 server error.",
    resulting_state: "request_error",
    failure_code: "server_error",
    affects_webhooks: false,
  },
  {
    name: "success_no_webhook",
    description: "The payment succeeds without sending a webhook.",
    resulting_state: "success",
    failure_code: null,
    affects_webhooks: false,
  },
  {
    name: "duplicate_webhook",
    description: "The payment succeeds and sends its webhook twice.",
    resulting_state: "success",
    failure_code: null,
    affects_webhooks: true,
  },
  {
    name: "late_webhook",
    description: "The payment succeeds and sends its webhook after a delay.",
    resulting_state: "success",
    failure_code: null,
    affects_webhooks: true,
  },
] as const;

export type Scenario = (typeof scenarioCatalogue)[number]["name"];

export interface ScenarioDefinition {
  name: Scenario;
  description: string;
  resulting_state: string;
  failure_code: string | null;
  affects_webhooks: boolean;
}

export interface ScenarioRuleConditions {
  network?: "airtel" | "tnm";
  amount_gt?: number;
  amount_lt?: number;
  amount_eq?: number;
  reference_starts_with?: string;
  phone_ends_with?: string;
  phone_starts_with?: string;
}

export interface ScenarioRule {
  when: ScenarioRuleConditions;
  then: Scenario;
}

export interface ScenarioRequest {
  amount: number;
  network: "airtel" | "tnm";
  reference: string;
  phone: string;
}

export function isScenario(value: unknown): value is Scenario {
  return typeof value === "string"
    && scenarioCatalogue.some((scenario) => scenario.name === value);
}

export function findMatchingScenarioRule(
  rules: ScenarioRule[],
  request: ScenarioRequest
): Scenario | undefined {
  const matchingRule = rules.find(({ when }) =>
    (when.network === undefined || when.network === request.network)
    && (when.amount_gt === undefined || request.amount > when.amount_gt)
    && (when.amount_lt === undefined || request.amount < when.amount_lt)
    && (when.amount_eq === undefined || request.amount === when.amount_eq)
    && (when.reference_starts_with === undefined
      || request.reference.startsWith(when.reference_starts_with))
    && (when.phone_ends_with === undefined || request.phone.endsWith(when.phone_ends_with))
    && (when.phone_starts_with === undefined || request.phone.startsWith(when.phone_starts_with))
  );
  return matchingRule?.then;
}

export function getScenarioDefinition(name: Scenario): ScenarioDefinition {
  const definition = scenarioCatalogue.find((scenario) => scenario.name === name);
  if (!definition) {
    throw new Error(`Unknown scenario: ${name}`);
  }
  return definition;
}

export function decideScenario(amount: number, phone: string): Scenario {
  if (amount === 13) {
    return "insufficient_funds";
  }
  if (phone.endsWith("0000")) {
    return "success";
  }
  if (phone.endsWith("0001")) {
    return "failed";
  }
  if (phone.endsWith("0002")) {
    return "pending_manual";
  }
  if (phone.endsWith("0003")) {
    return "timeout";
  }
  if (phone.endsWith("0004")) {
    return "duplicate_webhook";
  }
  if (phone.endsWith("0005")) {
    return "late_webhook";
  }
  return "success";
}
