// What is left to do after a v1 withdrawal, so a reload does not lose it.
//
// One record for each move: which asset on which chain, how much arrives, the address it goes to, and the
// commitment the withdrawal publishes, which is how the pools' public history
// shows it landed. All of that is in the public withdrawal transaction. The account
// to shield to is not, and is here only when it is not the one open here. It never
// holds the phrase, which v1 deposit was moved, or anything about the note made
// here. A move the user's own wallet sent also keeps that wallet and its transaction,
// both public too. That account is dropped once the move is shielded, and the rest when
// the user dismisses it.
import { findV1Pool, V1_ONE_STEP_CHAIN_ID, type V1Symbol } from '@/config/v1-move';
import type { PendingNote } from '@/services/sdk-types';
import { readShieldTo, type ShieldTo } from '@/services/v1-move/shield-to';

export type PendingMove = {
  chainId: number;
  symbol: V1Symbol;
  /** What the address receives, after the relayer's fee. */
  received: bigint;
  /** Null for a one-transaction move. A relayed one is never written to storage: see pending-store.ts. */
  recipient: `0x${string}` | null;
  published: bigint;
  startedAt: number;
  /** What this spends in v1, whatever the amount. Missing in older records. */
  spent?: bigint;
  /** The account to shield to, when it is not simply the one open here. Not stored once shielded. */
  to?: ShieldTo;
  /** Once shielded, read back from storage: which kind of account it was, not which one. */
  went?: ShieldTo['kind'];
  /** It is in the shielded balance: there is nothing left to do. */
  shielded?: true;
  /** The user's own wallet, when it sends the one-transaction move itself. */
  sender?: `0x${string}`;
  /** That wallet's transaction. Missing until the wallet says it sent it. */
  hash?: `0x${string}`;
  /** The note a one-transaction move makes here. In memory only, never encoded. */
  note?: PendingNote;
  /** That shield's transaction, sent by `recipient`. */
  shieldTx?: `0x${string}`;
  /** `recipient` is a one-time address (one-time.ts), and this wallet's signature makes its key again. */
  signer?: `0x${string}`;
};

/** After this long without the withdrawal appearing, it is treated as not sent. */
export const PENDING_MOVE_LIMIT_MS = 15 * 60_000;

/** Whether an earlier try can still land, so the same withdrawal is not sent again. */
export function isUnderWay(move: PendingMove, now: number): boolean {
  // A wallet that never answered may have sent nothing. The same deposit cannot pay twice.
  if (move.sender && !move.hash) return false;
  return now - move.startedAt <= PENDING_MOVE_LIMIT_MS;
}

/**
 * How much of a one-time address belongs to `move`. Parts of one v1 deposit share an
 * address, so while another part waits there each takes only its own. Null for all of it.
 */
export function oneTimeShare(moves: readonly PendingMove[], move: PendingMove): bigint | null {
  const shared = moves.some((one) => one.published !== move.published && one.chainId === move.chainId && !one.shielded
    && one.recipient !== null && one.recipient.toLowerCase() === move.recipient?.toLowerCase());
  return shared ? move.received : null;
}

/** Named one by one, so a note can never get in. */
export function encodePendingMoves(moves: readonly PendingMove[]): string {
  return JSON.stringify(moves.map(({ chainId, symbol, received, recipient, published, startedAt, shielded, sender, hash, spent, to, went, signer, shieldTx }) => (
    { chainId, symbol, received: received.toString(), recipient, published: published.toString(), startedAt, shielded, sender, hash, spent: spent?.toString(), to: shielded ? undefined : to, went: shielded ? to?.kind ?? went : undefined, signer, shieldTx })));
}

/** A record that cannot be read is left out. The others still count. */
export function decodePendingMoves(raw: string | null): PendingMove[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    // Before several could be under way, the one record was stored on its own.
    return (Array.isArray(value) ? value : [value]).flatMap((one) => decodeMove(one) ?? []);
  } catch {
    return [];
  }
}

function decodeMove(raw: unknown): PendingMove | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Record<string, unknown>;
  try {
    // Records written before the other chains were here name none: they are Ethereum's.
    const chainId = value.chainId ?? 1;
    if (typeof chainId !== 'number' || !findV1Pool(chainId, value.symbol as string)) return null;
    const address = (raw: unknown) => typeof raw === 'string' && /^0x[0-9a-fA-F]{40}$/.test(raw);
    const own = chainId === V1_ONE_STEP_CHAIN_ID && value.recipient === null && address(value.sender);
    if (!own && !address(value.recipient)) return null;
    if (value.hash !== undefined && !(own && typeof value.hash === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value.hash))) return null;
    if (typeof value.received !== 'string' || typeof value.published !== 'string') return null;
    if (typeof value.startedAt !== 'number') return null;
    if (value.spent !== undefined && typeof value.spent !== 'string') return null;
    const to = readShieldTo(value.to);
    // Shielding to the wrong account cannot be undone, so a record that lost it is not used.
    if (to === null) return null;
    const went = to?.kind ?? value.went;
    const { signer, shieldTx } = value;
    if (signer !== undefined && !(typeof signer === 'string' && /^0x[0-9a-fA-F]{40}$/.test(signer))) return null;
    return {
      chainId,
      symbol: value.symbol as V1Symbol,
      received: BigInt(value.received),
      recipient: value.recipient as `0x${string}` | null,
      published: BigInt(value.published),
      startedAt: value.startedAt,
      ...(value.spent ? { spent: BigInt(value.spent as string) } : {}),
      ...(to && value.shielded !== true ? { to } : {}),
      ...(value.shielded === true ? { shielded: true } : {}),
      ...(value.shielded === true && (went === 'other' || went === 'v1-key') ? { went } : {}),
      ...(own ? { sender: value.sender as `0x${string}` } : {}),
      ...(value.hash ? { hash: value.hash as `0x${string}` } : {}),
      ...(typeof shieldTx === 'string' && /^0x[0-9a-fA-F]{64}$/.test(shieldTx) ? { shieldTx: shieldTx as `0x${string}` } : {}),
      ...(signer ? { signer: signer as `0x${string}` } : {}),
    };
  } catch {
    return null;
  }
}
