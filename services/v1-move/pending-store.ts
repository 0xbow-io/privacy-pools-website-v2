// The moves still under way, kept in this browser. See pending.ts for what they hold.
import { envScopedStorageKey } from '@/config/app-environment';
import { decodePendingMoves, encodePendingMoves, type PendingMove } from '@/services/v1-move/pending';

const KEY = envScopedStorageKey('ppv2_v1_move_v1');
const listeners = new Set<() => void>();
let current: readonly PendingMove[] | undefined;

export function readPendingMoves(): readonly PendingMove[] {
  if (current === undefined) {
    try {
      const raw = localStorage.getItem(KEY);
      current = decodePendingMoves(raw);
      // Older builds kept the account of a shielded move.
      if (current.length > 0 && encodePendingMoves(current) !== raw) localStorage.setItem(KEY, encodePendingMoves(current));
    } catch { current ??= []; }
  }
  return current;
}

function write(moves: readonly PendingMove[]): void {
  current = moves;
  try {
    // A relayed one-transaction move leaves nothing to resume, and a record of it would
    // tie this browser to a deposit here. It lasts as long as the page. One sent by the
    // user's own wallet names that wallet on chain anyway.
    const kept = moves.filter((move) => move.recipient !== null || move.sender !== undefined);
    if (kept.length > 0) localStorage.setItem(KEY, encodePendingMoves(kept));
    else localStorage.removeItem(KEY);
  } catch { /* Storage is off: the records last as long as the page. */ }
  for (const listener of listeners) listener();
}

/** `published` names a move: every try at the same withdrawal publishes the same commitment. */
export function putPendingMove(move: PendingMove): void {
  const all = readPendingMoves();
  write(all.some((m) => m.published === move.published)
    ? all.map((m) => (m.published === move.published ? move : m))
    : [...all, move]);
}

export function dropPendingMove(published: bigint): void {
  write(readPendingMoves().filter((move) => move.published !== published));
}

export function subscribePendingMoves(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
