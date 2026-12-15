import { z } from "zod";
import type { WalletRow } from "../db/queries.js";

const nonNegativeInteger = z.number().int().nonnegative();

export const createWalletSchema = z.object({
  phone: z.string(),
  network: z.enum(["airtel", "tnm"]),
  balance: nonNegativeInteger,
  daily_limit: nonNegativeInteger.optional(),
  pin_attempts_remaining: nonNegativeInteger.optional(),
}).strict();

export const updateWalletSchema = z.object({
  balance: nonNegativeInteger.optional(),
  daily_limit: nonNegativeInteger.nullable().optional(),
  pin_attempts_remaining: nonNegativeInteger.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "At least one wallet field must be provided.",
});

export type CreateWalletInput = z.infer<typeof createWalletSchema>;
export type UpdateWalletInput = z.infer<typeof updateWalletSchema>;

export function walletResponse(wallet: WalletRow) {
  return {
    id: wallet.id,
    phone: wallet.phone,
    network: wallet.network,
    balance: wallet.balance,
    daily_limit: wallet.daily_limit,
    daily_spent_today: wallet.daily_spent_date === new Date().toISOString().slice(0, 10)
      ? wallet.daily_spent
      : 0,
    pin_attempts_remaining: wallet.pin_attempts_remaining,
    fake: true as const,
    created_at: wallet.created_at,
    updated_at: wallet.updated_at,
  };
}
