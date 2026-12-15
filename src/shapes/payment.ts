import { z } from "zod";

export const createPaymentSchema = z.object({
  amount: z.number().int().positive(),
  currency: z.literal("MWK"),
  phone: z.string(),
  network: z.enum(["airtel", "tnm"]),
  reference: z.string().trim().min(1),
  callback_url: z.string().url().optional(),
  sandbox: z.object({
    scenario: z.string().optional(),
    delay_ms: z.number().int().nonnegative().optional(),
  }).strict().optional(),
}).strict();

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;

export interface ApiError {
  status: "error";
  sandbox: true;
  code: string;
  message: string;
}

export function successResponse<T>(data: T): { status: "success"; sandbox: true; data: T } {
  return { status: "success", sandbox: true, data };
}

export function errorResponse(code: string, message: string): ApiError {
  return { status: "error", sandbox: true, code, message };
}

export function isPlausibleMalawiPhone(phone: string): boolean {
  return /^0(?:9|8)\d{8}$/.test(phone) || /^\+2659\d{8}$/.test(phone);
}
