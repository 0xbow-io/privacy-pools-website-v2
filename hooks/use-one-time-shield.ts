import { useCallback, useEffect, useRef, useState } from 'react';
import { keccak256, type Address, type Hex, type PublicClient } from 'viem';
import { useConfig } from 'wagmi';
import { getPublicClient } from 'wagmi/actions';

import { useKeystoreRegistrationModal } from '@/components/keystore-registration-modal-provider';
import { useTxActivity } from '@/components/tx-activity-provider';
import { useChainRouter } from '@/hooks/use-chain-router';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useTabCloseGuard } from '@/hooks/use-tab-close-guard';
import { useTorOperation } from '@/hooks/use-tor-operation';
import { MoveRefusal, type useV1Move } from '@/hooks/use-v1-move';
import { ownRegistrationRefusal } from '@/services/keystore-identity-status';
import { recordOwnAction } from '@/services/own-actions-store';
import { L1_DATA_FEE_WEI, oneTimeFees, oneTimeGasReserve, TRANSFER_GAS } from '@/services/v1-move/one-time-gas';
import { OneTimeRefusal, prepareOneTimeShield } from '@/services/v1-move/one-time-shield';
import { keepOneStepNote, type NoteStore } from '@/services/v1-move/one-step-note';
import { oneTimeShare, type PendingMove } from '@/services/v1-move/pending';
import { putPendingMove, readPendingMoves } from '@/services/v1-move/pending-store';
import type { OneTimeTx } from '@/services/v1-move/types';

export type OneTimeKeys = ReturnType<typeof useV1Move>['oneTime'];
type Kind = 'shield' | 'return';

/** Sends what a one-time address holds: into the shielded balance, or back to the wallet that made it. */
export function useOneTimeShield(pending: PendingMove & { recipient: Address }, keys: OneTimeKeys | null, onDone: (tx?: Hex) => void, onReturned: () => void) {
  const { chainId, symbol, recipient, signer, to } = pending;
  const config = useConfig();
  const { activeChain, selectChain } = useChainRouter();
  const { beginTx, endTx } = useTxActivity();
  const pool = usePoolSession();
  const latest = useRef(pool);
  useEffect(() => { latest.current = pool; }, [pool]);
  const { openKeystoreRegistrationModal } = useKeystoreRegistrationModal();
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<{ kind: Kind } | null>(null);
  const started = useRef<{ kind: Kind } | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useTorOperation(progress !== null);
  useTabCloseGuard(progress !== null);

  /** The unlocked session that will own the deposit, set up on this chain. */
  const openSession = useCallback(async () => {
    const session = await latest.current.ensureInitialized();
    // Someone else's account was checked before the withdrawal. Nothing of this one goes into the deposit.
    if (to?.kind === 'other') return session;
    const { assertCanDeposit, keystoreStatusForChain, identityMode } = latest.current;
    await assertCanDeposit(chainId).catch((err: Error) => { throw new OneTimeRefusal(err.message); });
    const registered = await session.isKeystoreRegistered();
    const refusal = ownRegistrationRefusal(await keystoreStatusForChain(chainId), registered);
    if (refusal) throw new OneTimeRefusal(refusal);
    if (!registered) {
      if (identityMode !== 'key') openKeystoreRegistrationModal({ title: 'Register before you shield', primaryLabel: 'Register' });
      throw new OneTimeRefusal('Register your account once, then shield again. Nothing was sent.');
    }
    return session;
  }, [chainId, openKeystoreRegistrationModal, to]);

  const send = useCallback(async (client: PublicClient, tx: OneTimeTx, keep?: (hash: Hex) => void) => {
    const raw = await keys!.sign(chainId, recipient, tx);
    // Kept before it goes out, so a page that dies here still finds out what came of it.
    keep?.(keccak256(raw));
    const hash = await client.sendRawTransaction({ serializedTransaction: raw });
    if (alive.current) setProgress('Waiting for confirmation');
    // This page broadcast it, so its provider already has it.
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 180_000 })
      .catch(() => { throw new OneTimeRefusal('Sent, but not confirmed yet. Wait a minute, then press again.'); });
    if (receipt.status !== 'success') throw new OneTimeRefusal('That did not go through. The funds are still at the one-time address. Try again.');
    return hash;
  }, [chainId, keys, recipient]);

  const run = useCallback(async (kind: Kind) => {
    const client = getPublicClient(config, { chainId }) as PublicClient | undefined;
    if (!client || !keys || !signer) return;
    beginTx();
    setError(null);
    setProgress('Preparing');
    try {
      if (!await keys.has(chainId, recipient)) {
        const owner = await keys.unlock((text) => { if (alive.current) setProgress(text); });
        if (!await keys.has(chainId, recipient)) {
          throw new OneTimeRefusal(owner.toLowerCase() === signer.toLowerCase()
            ? 'This address came from another v1 account. Open that one to go on.'
            : `Connect ${signer.slice(0, 6)}…${signer.slice(-4)}, the wallet you made this address with.`);
        }
        if (alive.current) setProgress('Preparing');
      }
      const [balance, gasPrice, nonce, sent] = await Promise.all([
        client.getBalance({ address: recipient }), client.getGasPrice(),
        client.getTransactionCount({ address: recipient }), client.getTransactionCount({ address: recipient, blockTag: 'pending' }),
      ]);
      if (sent > nonce) throw new OneTimeRefusal('Sent, but not confirmed yet. Wait a minute, then press again.');
      // Sent by this page earlier, so asking about it says nothing new.
      const earlier = pending.shieldTx && await client.getTransactionReceipt({ hash: pending.shieldTx })
        .catch((err: Error) => { if (err.name === 'TransactionReceiptNotFoundError') return null; throw err; });
      if (earlier && earlier.status === 'success') { onDone(earlier.transactionHash); return; }
      const share = oneTimeShare(readPendingMoves(), pending);
      const upTo = (value: bigint) => (share !== null && share < value ? share : value);
      if (kind === 'return') {
        const gas = (await client.estimateGas({ account: recipient, to: signer, value: 1n }).catch(() => TRANSFER_GAS)) * 6n / 5n;
        const spare = gas * gasPrice * 2n + (chainId === 1 ? 0n : L1_DATA_FEE_WEI);
        const fees = oneTimeFees({ spare, gas, gasPrice, chainId });
        if (balance <= spare || !fees) throw new OneTimeRefusal('Not enough there to pay for sending it.');
        if (alive.current) setProgress('Sending');
        await send(client, { to: signer, value: upTo(balance - spare), nonce, gas, ...fees });
        if (alive.current) onReturned();
        return;
      }
      const budget = upTo(balance - oneTimeGasReserve(gasPrice, chainId));
      if (budget <= 0n) throw new OneTimeRefusal('Not enough there to pay the gas right now. Try again when gas is lower.');
      const session = await openSession();
      if (!alive.current) return;
      setProgress('Proving');
      const { note, ...call } = await prepareOneTimeShield({ session, client, chainId, symbol, budget, to });
      if (!alive.current) return;
      const gas = (await client.estimateGas({ account: recipient, ...call })
        .catch(() => { throw new OneTimeRefusal('This would not go through right now. Nothing was sent. Try again in a moment.'); })) * 23n / 20n;
      const fees = oneTimeFees({ spare: balance - call.value, gas, gasPrice: await client.getGasPrice(), chainId });
      if (!fees) throw new OneTimeRefusal('Gas went up. Nothing was sent. Try again in a moment.');
      if (!alive.current) return;
      setProgress('Shielding');
      const hash = await send(client, { ...call, nonce, gas, ...fees }, (shieldTx) => putPendingMove({ ...pending, shieldTx }));
      const { noteManager } = latest.current.getCommittedManagers();
      const { sessionTarget, exportAccount, refreshNotes } = latest.current;
      if (noteManager && sessionTarget?.chainId === chainId
        && keepOneStepNote(noteManager as unknown as NoteStore, note, hash, sessionTarget.address)) {
        recordOwnAction({ kind: 'shield', chainId, txHash: hash.toLowerCase(), timestamp: Date.now() });
        refreshNotes();
        exportAccount().catch(() => { /* the next scan writes it */ });
      }
      onDone(hash);
    } catch (err) {
      if (alive.current) {
        setError(err instanceof OneTimeRefusal || err instanceof MoveRefusal ? err.message
          : 'Something went wrong. The funds are still at the one-time address. Try again.');
      }
    } finally {
      endTx();
      if (alive.current) setProgress(null);
    }
  }, [beginTx, chainId, config, endTx, keys, onDone, onReturned, openSession, pending, recipient, send, signer, symbol, to]);

  // The session follows the selected network, so it starts once the switch has rendered.
  useEffect(() => {
    if (request === null || started.current === request || (request.kind === 'shield' && activeChain?.id !== chainId)) return;
    started.current = request;
    void run(request.kind);
  }, [activeChain?.id, chainId, request, run]);

  const start = useCallback((kind: Kind) => {
    setError(null);
    setRequest({ kind });
    if (kind === 'shield' && activeChain?.id !== chainId) void selectChain(chainId);
  }, [activeChain?.id, chainId, selectChain]);

  return { progress, error, shield: () => start('shield'), giveBack: () => start('return') };
}
