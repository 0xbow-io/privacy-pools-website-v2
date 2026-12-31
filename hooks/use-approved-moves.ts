import { useMemo } from 'react';

import { useNotes } from '@/hooks/use-notes';
import type { PendingMove } from '@/services/v1-move/pending';

/**
 * The moves whose shield is approved, by `published`. Read off the notes this account
 * already holds, so asking never makes a request. One that went to another account
 * stays unknown.
 */
export function useApprovedMoves(moves: readonly PendingMove[]): ReadonlySet<bigint> {
  const { notes } = useNotes();
  return useMemo(() => {
    const approved = new Set(notes.filter((note) => note.txHash && !['PENDING', 'INACTIVE', 'REJECTED'].includes(String(note.status).toUpperCase()))
      .map((note) => String(note.txHash).toLowerCase()));
    return new Set(moves.filter((move) => move.shieldTx && approved.has(move.shieldTx.toLowerCase())).map((move) => move.published));
  }, [moves, notes]);
}
