// How much of one v1 deposit to move. What is left stays in v1 as its own note.
import { parseTokenAmount } from '@/services/token-amount';

export type MoveAmount =
  /** `left` stays in v1. */
  | { ok: true; amount: bigint; left: bigint }
  | { ok: false; reason: string | null };

/** `typed` null means all of it. */
export function readMoveAmount(typed: string | null, balance: bigint, decimals: number): MoveAmount {
  if (typed === null) return { ok: true, amount: balance, left: 0n };
  const value = typed.trim();
  // Still being typed: there is nothing to correct yet.
  if (value === '' || value === '.') return { ok: false, reason: null };
  if (!/^(\d+\.?\d*|\.\d+)$/.test(value)) return { ok: false, reason: 'Enter a number.' };
  if ((value.split('.')[1] ?? '').length > decimals) return { ok: false, reason: `Use at most ${decimals} decimals.` };
  const amount = parseTokenAmount(value, decimals);
  if (amount === 0n) return { ok: false, reason: null };
  if (amount > balance) return { ok: false, reason: 'More than this deposit has.' };
  return { ok: true, amount, left: balance - amount };
}
