import { useEffect, useRef, useState } from 'react';
import { usePublicClient } from 'wagmi';
import { V1_ONE_STEP_CHAIN_ID } from '@/config/v1-move';
import { PENDING_MOVE_LIMIT_MS, type PendingMove } from '@/services/v1-move/pending';

/**
 * By hash, the block that the user's own transaction, or the one that replaced it, went into.
 * Only for moves their wallet broadcast itself. Any other has no `sender`, and
 * nothing is looked up for it.
 */
export function useOwnMoveReceipts(moves: readonly PendingMove[]): Readonly<Record<string, bigint>> {
  const client = usePublicClient({ chainId: V1_ONE_STEP_CHAIN_ID });
  const [settled, setSettled] = useState<Record<string, bigint>>({});
  const asked = useRef(new Set<string>());
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  useEffect(() => {
    if (!client) return;
    for (const { sender, hash } of moves) {
      if (!sender || !hash || asked.current.has(hash)) continue;
      asked.current.add(hash);
      client.waitForTransactionReceipt({ hash, timeout: PENDING_MOVE_LIMIT_MS })
        .then((receipt) => { if (live.current) setSettled((all) => ({ ...all, [hash]: receipt.blockNumber })); })
        .catch(() => { /* no receipt: the history says whether it landed */ });
    }
  }, [moves, client]);
  return settled;
}
