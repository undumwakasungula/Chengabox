export type Scenario =
  | "insufficient_funds"
  | "success"
  | "failed"
  | "pending"
  | "expired"
  | "success_duplicate"
  | "success_late";

export interface ScenarioRule {
  matchesAmount?: (amount: number) => boolean;
  matchesPhone?: (phone: string) => boolean;
  scenario: Scenario;
  failureCode: string | null;
}

export const scenarioRules: ScenarioRule[] = [
  { matchesAmount: (amount) => amount === 13, scenario: "insufficient_funds", failureCode: "insufficient_funds" },
  { matchesPhone: (phone) => phone.endsWith("0000"), scenario: "success", failureCode: null },
  { matchesPhone: (phone) => phone.endsWith("0001"), scenario: "failed", failureCode: "payment_failed" },
  { matchesPhone: (phone) => phone.endsWith("0002"), scenario: "pending", failureCode: null },
  { matchesPhone: (phone) => phone.endsWith("0003"), scenario: "expired", failureCode: "payment_expired" },
  { matchesPhone: (phone) => phone.endsWith("0004"), scenario: "success_duplicate", failureCode: null },
  { matchesPhone: (phone) => phone.endsWith("0005"), scenario: "success_late", failureCode: null },
];
