// The note a one-transaction move made, as the account keeps it.
//
// The normal shield writes its own note once its transaction confirms, so the
// balance shows at once. A one-transaction move is relayed, and looking up its
// transaction or block would tie this browser to it. So the note goes in with no
// time yet, like any other relayed output, and the bulk note index fills it in.
// Nothing here makes a request.
import type { Note, PendingNote } from '@/services/sdk-types';

/** The parts of the SDK's note manager this needs. */
export type NoteStore = { getNote: (commitment: Note['commitment']) => unknown; addNote: (note: Note) => void };

/**
 * Adds `note` unless the scan found it first. False when it belongs to another
 * account than the one unlocked now: the scan finds it for its owner.
 */
export function keepOneStepNote(store: NoteStore, note: PendingNote, txHash: string, account: string): boolean {
  const { ownerAddress, isOwned, noteSecret } = note as { ownerAddress?: unknown; isOwned?: unknown; noteSecret?: unknown };
  if (isOwned === false || !noteSecret || typeof ownerAddress !== 'string'
    || ownerAddress.toLowerCase() !== account.toLowerCase()) return false;
  try {
    if (store.getNote(note.commitment)) return true;
  } catch { /* The SDK throws for a note it does not have. */ }
  store.addNote({
    ...note, status: 'PENDING', createdAtBlock: '0x0', spentAtBlock: null, txHash,
  } as unknown as Note);
  return true;
}
