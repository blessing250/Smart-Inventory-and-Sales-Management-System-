import { z } from 'zod';

const date = z.iso.date();
const minorAmount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

export const reconciliationCommand = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('start'),
    account_id: z.string().min(1).max(100),
    period_start: date,
    period_end: date,
    actual_balance: minorAmount,
  }).refine(row => row.period_start <= row.period_end, 'Choose a valid reconciliation period.'),
  z.object({
    action: z.literal('statement'),
    reconciliation_id: z.string().min(1),
    date,
    reference: z.string().trim().min(1).max(100),
    description: z.string().trim().min(1).max(300),
    direction: z.enum(['inflow', 'outflow']),
    amount_minor: minorAmount.min(1),
  }),
  z.object({
    action: z.literal('match'),
    reconciliation_id: z.string().min(1),
    system_entry_id: z.string().min(1),
    statement_entry_id: z.string().min(1),
  }),
  z.object({
    action: z.literal('missing'),
    reconciliation_id: z.string().min(1),
    system_entry_id: z.string().min(1),
    reason: z.string().trim().min(1).max(500),
  }),
  z.object({ action: z.literal('complete'), reconciliation_id: z.string().min(1) }),
  z.object({
    action: z.literal('adjust'),
    reconciliation_id: z.string().min(1),
    reason: z.string().trim().min(1).max(500),
    rate_micros: z.number().int().min(1).max(10000000000).optional(),
  }),
]);

export type ReconciliationCommand = z.infer<typeof reconciliationCommand>;
