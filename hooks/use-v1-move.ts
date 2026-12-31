import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getAccount, sendTransaction, signTypedData } from '@wagmi/core';
import type { Address, Hex } from 'viem';
import { useAccount, useConfig, usePublicClient } from 'wagmi';
import { useTxActivity } from '@/components/tx-activity-provider';
import { V1_ONE_STEP_CHAIN_ID, v1PoolOf } from '@/config/v1-move';
import { getGasPrice } from 'wagmi/actions';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useTabCloseGuard } from '@/hooks/use-tab-close-guard';
import { useTorOperation } from '@/hooks/use-tor-operation';
import { classifyRegistrationError, collectErrorText } from '@/services/gasless-registration';
import type { PoolSession } from '@/services/sdk-types';
import type { V1PublicState } from '@/services/v1-move/feed';
import { OneStepUnavailable, quoteOneStep, sendOneStep, type OneStepQuote } from '@/services/v1-move/one-step';
import { buildOneStepWithdrawal, OneStepRefusal, oneStepRelayerUrl } from '@/services/v1-move/one-step-deposit';
import {
  migrateCallData, needsGasText, OWN_MOVE_GAS_ESTIMATE, OwnMoveNotSent, ownMoveCost, ownMoveQuote, sendOwnMove,
} from '@/services/v1-move/own-send';
import { oneTimeTypedData } from '@/services/v1-move/one-time';
import { oneTimeGasReserve } from '@/services/v1-move/one-time-gas';
import { loadV1ProvingFiles, v1Feeds, v1MoveChains } from '@/services/v1-move/public-feed';
import { isUnderWay, type PendingMove } from '@/services/v1-move/pending';
import { dropPendingMove, putPendingMove, readPendingMoves, subscribePendingMoves } from '@/services/v1-move/pending-store';
import { quoteV1Withdrawal, sendV1Withdrawal, V1RelayerError, type V1Quote } from '@/services/v1-move/relayer';
import { isSpent, withdrawalOf } from '@/services/v1-move/history';
import type { ShieldTo } from '@/services/v1-move/shield-to';
import type { OneTimeTx, V1Deposit, V1Found } from '@/services/v1-move/types';
import type { KeyRegistration } from '@/services/v1-move/v2-key';
import { v1SeedTypedData, type V1SeedVersion } from '@/services/v1-move/wallet-seed';
import { V1MoveWorker, V1WorkerError } from '@/services/v1-move/worker-client';
import { priceWalletTx, walletTxCostWei } from '@/services/wallet-tx-fees';
import { signAfterReconnect } from '@/services/wallet-reconnect';

/** How many times a proof is retried while the approval list catches up with the chain. */
const STALE_RETRIES = 8;

type V1AnyQuote = V1Quote | OneStepQuote;
/** `amount` is what leaves v1, out of `deposit.value`. */
export type V1ReviewItem = { deposit: V1Deposit; amount: bigint; quote: V1AnyQuote; /** Null when it is one transaction, straight into this app. */ recipient: Address | null; /** What a one-time address keeps for its own gas. */ gas?: bigint };
/** `items` are those still to be sent, out of `total`. */
export type V1Review = { to?: ShieldTo; /** The wallet whose signature made the recipients, when they are one-time addresses. */ signer?: Address; items: readonly V1ReviewItem[]; total: number; own?: OwnSender };
/** 'unclear' when the wallet may or may not have sent it, 'gone' when the screen or the account is. */
type Outcome = 'sent' | 'unclear' | 'gone' | { quote: V1AnyQuote; why: string };
/** The wallet that sends the move itself, the account here that was open then, and the likely gas cost of all. */
type OwnSender = { sender: Address; account: string | null; gasWei: bigint };
/** 'refused' when the relayer cannot do one step at all, 'failed' when this try did not work. */
export type OneStepAnswer = 'refused' | 'failed' | null;
/** The session that proves the deposit of a one-transaction move. */
export type DirectSession = (to?: ShieldTo) => Promise<PoolSession>;
/** How the open v1 account was reached. The address is the wallet that signed, which may no longer be the connected one. */
export type V1Source = { version: V1SeedVersion; address: Address } | 'phrase';
export type V1MovePhase = 'phrase' | 'opening' | 'list' | 'quoting' | 'review' | 'moving';

const WORKER_ERRORS: Record<string, string> = {
  'one-time': 'This wallet cannot make a one-time address. Use an address of yours instead.',
  phrase: 'This is not a valid recovery phrase.',
  signature: 'This wallet cannot sign in to v1. Use your recovery phrase instead.',
  history: 'Could not read your v1 deposits. Try again.',
  'not-approved': 'This deposit is not approved on v1 yet. Try again once it is.',
  stale: 'v1 is still updating. Try again in a few minutes.',
  proof: 'Could not build the proof. Nothing was sent. Try again.',
  worker: 'Something went wrong. Reload the page and try again.',
};

/** A refusal whose message is written for the user. */
export class MoveRefusal extends Error {}
const EARLIER_MOVE = 'Another migration of this deposit is still on its way. Nothing was sent. Wait for it first.';
const ALREADY_MOVED = 'This deposit was already used. Nothing was sent. Open your v1 account again to see what is left.';

function errorText(error: unknown): string {
  if (error instanceof MoveRefusal) return error.message;
  if (error instanceof V1WorkerError) return WORKER_ERRORS[error.code];
  if (error instanceof OneStepRefusal || error instanceof OwnMoveNotSent) return error.message;
  if (error instanceof OneStepUnavailable) return 'The relayer cannot shield this deposit in one step right now.';
  if (error instanceof V1RelayerError) return 'The relayer refused this. Nothing was sent. Try again.';
  return 'Something went wrong. Nothing was sent. Try again.';
}

const WALLET_CHANGED = 'Your wallet or account changed. Nothing was sent. Go back and start again.';

function answerOf(error: unknown): OneStepAnswer {
  if (error instanceof OneStepUnavailable) return 'refused';
  return error instanceof V1RelayerError ? 'failed' : null;
}

function requireMigrator({ chainId }: V1Deposit): Address {
  const migrator = chainId === V1_ONE_STEP_CHAIN_ID ? v1Feeds().snapshot()[chainId]?.data?.migrator : null;
  if (!migrator?.deployed) throw new OneStepRefusal('This is not available yet. You can withdraw to an address instead.');
  return migrator.address;
}

function requireTerms(state: V1PublicState, deposit: V1Deposit) {
  const terms = state.terms?.[deposit.symbol];
  if (!terms) throw new OneStepRefusal('Could not read the deposit terms. Try again in a moment.');
  return terms;
}

function quoteFor(deposit: V1Deposit, amount: bigint, recipient: Address | null): Promise<V1AnyQuote> {
  return recipient === null
    ? quoteOneStep(oneStepRelayerUrl(), V1_ONE_STEP_CHAIN_ID, v1PoolOf(deposit), amount, requireMigrator(deposit))
    : quoteV1Withdrawal(v1PoolOf(deposit), amount, recipient);
}

function signInErrorText(error: unknown): string {
  if (error instanceof V1WorkerError) return WORKER_ERRORS[error.code];
  // The wallet's own words are matched, never shown.
  return classifyRegistrationError('', false, collectErrorText(error)) === 'rejected'
    ? 'Cancelled in your wallet.'
    : 'Your wallet could not sign. Try again, or use your recovery phrase.';
}

/** Public v1 data of every chain, read on its own clock for as long as the screen is open. */
export function useV1Feeds() {
  const feeds = v1Feeds();
  useEffect(() => feeds.start(), [feeds]);
  return useSyncExternalStore(feeds.subscribe, feeds.snapshot, feeds.snapshot);
}

/** A chain whose deposits are not in the list. `failed` when it was tried. */
export type V1Unread = { chainId: number; failed: boolean };
const BUSY = -1;

const NONE: readonly PendingMove[] = [];

export function usePendingMoves() {
  return useSyncExternalStore(subscribePendingMoves, readPendingMoves, () => NONE);
}

export function useV1Move() {
  const views = useV1Feeds();
  const [phase, setPhase] = useState<V1MovePhase>('phrase');
  const [progress, setProgress] = useState('');
  const [sending, setSending] = useState(false);
  /** How many moves there will be once every deposit being moved has its record. */
  const [expected, setExpected] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** What the open account has on each chain read so far. Null after a try that failed. */
  const [found, setFound] = useState<Record<number, V1Found | null>>({});
  const [review, setReview] = useState<V1Review | null>(null);
  const [oneStepAnswer, setOneStepAnswer] = useState<OneStepAnswer>(null);
  const [source, setSource] = useState<V1Source>('phrase');
  const [signing, setSigning] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const config = useConfig();
  const { address, connector } = useAccount();
  const { isSmartWallet, sessionTarget } = usePoolSession();
  const client = usePublicClient({ chainId: V1_ONE_STEP_CHAIN_ID });
  const { beginTx, endTx } = useTxActivity();
  /** Whose one-time addresses the open worker can make, so nobody signs for them twice. */
  const oneTimeFor = useRef<{ worker: V1MoveWorker; owner: Address } | null>(null);
  /** Goes up with everything that makes an unanswered wallet prompt stale. */
  const attempt = useRef(0);
  const worker = useRef<V1MoveWorker | null>(null);
  /** By chain, which copy the open account was last looked for in, so each is tried once. */
  const tried = useRef<Record<number, number>>({});
  const alive = useRef(true);
  /** Chains where part of a deposit left. What stayed is in the list again once v1's history has the move. */
  const partial = useRef(new Set<number>());

  useTorOperation(phase === 'quoting' || phase === 'review' || phase === 'moving');
  useTabCloseGuard(phase === 'moving');

  // With the screen, not with the first proof, so the download times nothing.
  useEffect(() => { loadV1ProvingFiles().catch(() => { /* asked for again by the proof */ }); }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      worker.current?.close();
      worker.current = null;
    };
  }, []);

  /** A prompt still open in the wallet no longer counts, whatever it answers. */
  const dropSignIn = useCallback(() => {
    attempt.current += 1;
    setSigning(false);
    setSignInError(null);
  }, []);

  /** Takes `next`, which has its phrase, as the open account. The effect below reads it. */
  const begin = useCallback((next: V1MoveWorker, from: V1Source) => {
    worker.current?.close();
    worker.current = next;
    tried.current = {};
    setFound({});
    setError(null);
    setSource(from);
    setPhase('opening');
  }, []);

  /** Looks for the account on each chain as its copy arrives. This only computes: it asks for nothing. */
  useEffect(() => {
    const held = worker.current;
    if (!held || phase === 'phrase') return;
    for (const { id: chainId } of v1MoveChains()) {
      const state = views[chainId]?.data;
      const last = tried.current[chainId];
      if (!state || found[chainId] || last === BUSY || last === state.readAt) continue;
      tried.current[chainId] = BUSY;
      const done = (result: V1Found | null) => {
        if (!alive.current || worker.current !== held) return;
        tried.current[chainId] = state.readAt;
        setFound((all) => ({ ...all, [chainId]: result }));
        if (result) setPhase((now) => (now === 'opening' ? 'list' : now));
      };
      held.call<'open'>({ type: 'open', chainId, pools: state.pools, aspLeaves: state.aspLeaves }).then(done, () => done(null));
    }
  }, [found, phase, views]);

  /** The move is in v1's history, so the account is looked for again in that copy. */
  useEffect(() => {
    if (phase === 'moving' || phase === 'review' || phase === 'quoting') return;
    for (const chainId of partial.current) {
      const pools = views[chainId]?.data?.pools;
      const mine = readPendingMoves().filter((move) => move.chainId === chainId && move.spent !== undefined);
      if (!pools || mine.some((move) => !isSpent(pools, move.spent!) && isUnderWay(move, Date.now()))) continue;
      partial.current.delete(chainId);
      delete tried.current[chainId];
      setFound((all) => { const { [chainId]: _old, ...rest } = all; return rest; });
    }
  }, [phase, views]);

  const deposits = useMemo(() => v1MoveChains().flatMap(({ id }) => found[id]?.deposits ?? []), [found]);
  const needsKeyUpdate = useMemo(() => Object.values(found).reduce((sum, chain) => sum + (chain?.needsKeyUpdate ?? 0), 0), [found]);
  const unread = useMemo(() => v1MoveChains().filter(({ id }) => !found[id]).map(({ id }): V1Unread => (
    { chainId: id, failed: found[id] === null || (views[id].failed && !views[id].data) })), [found, views]);

  /** The phrase goes straight to the worker. Nothing here keeps it. */
  const open = useCallback(async (phrase: string) => {
    dropSignIn();
    setError(null);
    const next = new V1MoveWorker();
    try {
      await next.call<'phrase'>({ type: 'phrase', phrase });
      if (alive.current) begin(next, 'phrase');
      else next.close();
    } catch (err) {
      next.close();
      if (alive.current) setError(errorText(err));
    }
  }, [begin, dropSignIn]);

  /**
   * v1's own wallet sign-in. The signature is as secret as the phrase: it goes from
   * the wallet to the worker and nowhere else. That is why this does not use wagmi's
   * hook, which keeps its last result. What is open now stays open until it is good.
   */
  const signIn = useCallback(async (version: V1SeedVersion) => {
    if (!address) return;
    dropSignIn();
    if (isSmartWallet) { setSignInError(WORKER_ERRORS.signature); return; }
    const mine = attempt.current;
    const current = () => alive.current && attempt.current === mine;
    let next: V1MoveWorker | null = null;
    setSigning(true);
    try {
      const signature = await signAfterReconnect(
        () => signTypedData(config, { ...v1SeedTypedData(address, version), account: address, connector }),
        { getStatus: () => config.state.status, subscribe: (listener) => config.subscribe((state) => state.status, listener) },
      );
      if (!current()) return;
      next = new V1MoveWorker();
      await next.call<'sign-in'>({ type: 'sign-in', signature, address, version });
      if (!current()) { next.close(); return; }
      setSigning(false);
      begin(next, { version, address });
    } catch (err) {
      next?.close();
      if (!current()) return;
      setSigning(false);
      setSignInError(signInErrorText(err));
    }
  }, [address, begin, config, connector, dropSignIn, isSmartWallet]);

  const held = useCallback((): V1MoveWorker => {
    if (!worker.current) throw new V1WorkerError('phrase');
    return worker.current;
  }, []);

  /** Has the connected wallet sign for its one-time addresses, twice, to see that it can find them again. */
  const unlockOneTime = useCallback(async (onStep: (text: string) => void): Promise<Address> => {
    const open = worker.current;
    if (!open || !address) throw new MoveRefusal('Connect your wallet first.');
    if (oneTimeFor.current?.worker === open && oneTimeFor.current.owner === address) return address;
    if (isSmartWallet) throw new MoveRefusal(WORKER_ERRORS['one-time']);
    const signatures: `0x${string}`[] = [];
    try {
      for (const nth of [1, 2]) {
        onStep(`Sign ${nth} of 2 in your wallet`);
        signatures.push(await signAfterReconnect(
          () => signTypedData(config, { ...oneTimeTypedData(address), account: address, connector }),
          { getStatus: () => config.state.status, subscribe: (listener) => config.subscribe((state) => state.status, listener) },
        ));
      }
    } catch (err) {
      throw new MoveRefusal(classifyRegistrationError('', false, collectErrorText(err)) === 'rejected'
        ? 'Cancelled in your wallet. Nothing was sent.' : 'Your wallet could not sign. Nothing was sent. Try again.');
    }
    await open.call<'one-time'>({ type: 'one-time', owner: address, signatures: [signatures[0], signatures[1]] });
    oneTimeFor.current = { worker: open, owner: address };
    return address;
  }, [address, config, connector, isSmartWallet]);

  /** `recipient` null means one transaction each, straight into this app. 'one-time' is a new address for each deposit. */
  const quote = useCallback(async (picked: readonly V1Deposit[], recipient: Address | 'one-time' | null, to?: ShieldTo, part?: bigint) => {
    if (picked.length === 0) return;
    dropSignIn();
    setError(null);
    setProgress('Getting the fee');
    setPhase('quoting');
    try {
      const items: V1ReviewItem[] = [];
      const signer = recipient === 'one-time' ? await unlockOneTime((text) => { if (alive.current) setProgress(text); }) : undefined;
      setProgress('Getting the fee');
      for (const deposit of picked) {
        const amount = part ?? deposit.value;
        const target = recipient === 'one-time' ? await held().call<'one-time-address'>({ type: 'one-time-address', id: deposit.id }) : recipient;
        const gas = signer ? oneTimeGasReserve(await getGasPrice(config, { chainId: deposit.chainId }), deposit.chainId) : undefined;
        items.push({ deposit, amount, quote: await quoteFor(deposit, amount, target), recipient: target, gas });
        if (!alive.current) return;
      }
      setReview({ to, signer, items, total: items.length });
      setPhase('review');
    } catch (err) {
      if (!alive.current) return;
      if (recipient === null) setOneStepAnswer(answerOf(err));
      setError(errorText(err));
      setPhase('list');
    }
  }, [config, dropSignIn, held, unlockOneTime]);

  /** The same move, sent by the connected wallet. No relayer is asked. */
  const quoteOwn = useCallback(async (picked: readonly V1Deposit[], to?: ShieldTo, part?: bigint) => {
    if (!address || !client || picked.length === 0) return;
    dropSignIn();
    setError(null);
    setPhase('quoting');
    try {
      picked.forEach(requireMigrator);
      const count = BigInt(picked.length);
      const [gasPriceWei, balance] = await Promise.all([client.getGasPrice(), client.getBalance({ address })])
        .catch(() => { throw new OwnMoveNotSent('Could not read the gas price. Try again.'); });
      const most = walletTxCostWei({ gasUnits: OWN_MOVE_GAS_ESTIMATE, gasPriceWei, chainId: V1_ONE_STEP_CHAIN_ID }) * count;
      if (!isSmartWallet && balance < most) throw new OwnMoveNotSent(needsGasText(most));
      if (!alive.current) return;
      setReview({
        to, total: picked.length,
        items: picked.map((deposit) => {
          const amount = part ?? deposit.value;
          return { deposit, amount, quote: ownMoveQuote(amount, address), recipient: null };
        }),
        own: { sender: address, account: to ? null : sessionTarget?.address ?? null, gasWei: ownMoveCost(gasPriceWei, V1_ONE_STEP_CHAIN_ID) * count },
      });
      setPhase('review');
    } catch (err) {
      if (!alive.current) return;
      setError(errorText(err));
      setPhase('list');
    }
  }, [address, client, dropSignIn, isSmartWallet, sessionTarget]);

  /** The wallet's own transaction, so it may be looked up. False when it is unclear whether it was sent. */
  const sendOwn = useCallback(async (own: OwnSender, to: Address, data: Hex, pending: PendingMove): Promise<boolean> => {
    if (!client) throw new OwnMoveNotSent('Something went wrong. Nothing was sent. Try again.');
    const tx = { account: own.sender, to, data, value: 0n };
    const mine = () => readPendingMoves().some((move) => move.published === pending.published && move.startedAt === pending.startedAt);
    beginTx();
    try {
      const hash = await sendOwnMove({
        simulate: () => client.call(tx),
        price: () => priceWalletTx(client, tx, undefined, V1_ONE_STEP_CHAIN_ID),
        balance: () => client.getBalance({ address: own.sender }),
        smartWallet: isSmartWallet === true,
        send: (fields) => {
          const now = getAccount(config);
          if (!alive.current || now.address !== own.sender) throw new OwnMoveNotSent(WALLET_CHANGED);
          if (now.chainId !== V1_ONE_STEP_CHAIN_ID) throw new OwnMoveNotSent('Switch your wallet to Ethereum and try again.');
          // Written first: a page closed with the prompt open still knows what to look for.
          putPendingMove(pending);
          return sendTransaction(config, { ...tx, connector: now.connector, chainId: V1_ONE_STEP_CHAIN_ID as number, ...fields });
        },
      });
      putPendingMove({ ...pending, hash });
      return true;
    } catch (err) {
      if (!(err instanceof OwnMoveNotSent)) return false;
      if (mine()) dropPendingMove(pending.published);
      throw err;
    } finally {
      endTx();
    }
  }, [beginTx, client, config, endTx, isSmartWallet]);

  /** It is on its way, so the open list no longer has it. */
  const dropDeposit = useCallback((deposit: V1Deposit) => setFound((all) => {
    const chain = all[deposit.chainId];
    return chain ? { ...all, [deposit.chainId]: { ...chain, deposits: chain.deposits.filter((d) => d.id !== deposit.id) } } : all;
  }), []);

  const confirmOne = useCallback(async (
    held: V1MoveWorker, { deposit, amount, quote: seen, recipient }: V1ReviewItem, { to, own, signer }: V1Review, session: DirectSession,
  ): Promise<Outcome> => {
    const pool = v1PoolOf(deposit);
    const gone = () => !alive.current || worker.current !== held;
    for (let attempt = 0; ; attempt += 1) {
      const state = v1Feeds().snapshot()[deposit.chainId].data ?? await v1Feeds().next(deposit.chainId);
      // Quotes are short-lived, so the one that is proved is asked for now.
      const fresh = own ? seen : await quoteFor(deposit, amount, recipient);
      if (gone()) return 'gone';
      if (fresh.received < (seen.received * 998n) / 1000n) return { quote: fresh, why: 'The fee went up. Check it and confirm again.' };
      setProgress('Proving');
      try {
        const { withdrawal, note } = 'withdrawal' in fresh ? { withdrawal: fresh.withdrawal, note: undefined } : await buildOneStepWithdrawal({
          session: await session(to), symbol: deposit.symbol, amount, to, quote: fresh,
          migrator: requireMigrator(deposit), vettingFeeBps: requireTerms(state, deposit).vettingFeeBps,
        });
        if (own?.account && String((note as { ownerAddress?: unknown }).ownerAddress).toLowerCase() !== own.account.toLowerCase()) {
          throw new OwnMoveNotSent(WALLET_CHANGED);
        }
        const proof = await held.call<'prove'>({
          type: 'prove', id: deposit.id, withdrawal, amount,
          leaves: state.pools.find((p) => p.symbol === deposit.symbol)!.leaves,
          aspLeaves: state.aspLeaves, stateRoot: state.stateRoots[deposit.symbol]!, aspRoot: state.aspRoot,
        });
        if (gone()) return 'gone';
        const [published, spent] = proof.publicSignals.map(BigInt);
        // Every try with the same amount publishes the same commitment, so its record says where an earlier one went.
        if (readPendingMoves().some((move) => move.published === published && isUnderWay(move, Date.now()))) return 'sent';
        const pending: PendingMove = { chainId: deposit.chainId, symbol: deposit.symbol, received: fresh.received, recipient, published, spent, startedAt: Date.now(), ...(to ? { to } : {}) };
        // The relayer can report a failure for a move it did send. The history shows if it landed.
        if (recipient === null && withdrawalOf(state.pools, published)) {
          putPendingMove(pending);
          return 'sent';
        }
        // The same deposit with another amount publishes something else, but spends the same note.
        if (readPendingMoves().some((move) => move.spent === spent && move.published !== published && isUnderWay(move, Date.now()))) throw new MoveRefusal(EARLIER_MOVE);
        if (isSpent(state.pools, spent)) throw new MoveRefusal(ALREADY_MOVED);
        setSending(true);
        if (own) {
          setProgress('Confirm in your wallet');
          const data = migrateCallData(withdrawal, proof, pool.scope);
          const sent = await sendOwn(own, withdrawal.processooor as Address, data, { ...pending, sender: own.sender, note });
          if (gone()) return 'gone';
          return sent ? 'sent' : 'unclear';
        }
        setProgress('Sending');
        // Written first: a page closed from here on still knows what to look for.
        putPendingMove({ ...pending, note, ...(signer ? { signer } : {}) });
        try {
          if ('withdrawal' in fresh) await sendV1Withdrawal(pool, fresh, proof);
          else await sendOneStep(oneStepRelayerUrl(), V1_ONE_STEP_CHAIN_ID, pool, withdrawal, proof);
        } catch (err) {
          // Anything but a clear refusal may still land: the record stays, and the
          // pools' history says which it was.
          if (!(err instanceof V1RelayerError && err.sent)) { dropPendingMove(published); throw err; }
        }
        return gone() ? 'gone' : 'sent';
      } catch (err) {
        setSending(false);
        if (recipient === null && err instanceof V1RelayerError) {
          // The proof fixes the fee, so a refusal over gas needs a new quote and a new proof.
          setOneStepAnswer('failed');
          return { quote: await quoteFor(deposit, amount, null), why: 'The relayer refused this. Check the fee and confirm again.' };
        }
        if (!(err instanceof V1WorkerError && err.code === 'stale') || attempt >= STALE_RETRIES) throw err;
        setProgress('Waiting for v1 to update');
        v1Feeds().distrustLists();
        await v1Feeds().next(deposit.chainId);
        if (gone()) return 'gone';
      }
    }
  }, [sendOwn]);

  /** Moves the reviewed deposits one after another, and stops at the first that cannot go. `session` is needed only for one-transaction moves. */
  const confirm = useCallback(async (session: DirectSession) => {
    const held = worker.current;
    if (!review || !held) return;
    if (review.own && getAccount(config).address !== review.own.sender) { setError(WALLET_CHANGED); return; }
    const { total } = review;
    let left = review.items;
    setExpected(readPendingMoves().length + left.length);
    const stop = (items: readonly V1ReviewItem[], why: string) => {
      const sent = total - items.length;
      setReview({ ...review, items });
      setError(sent > 0 ? `${sent} of ${total} sent. ${why.replace('Nothing was sent', 'The next one was not sent')}` : why);
      setPhase('review');
    };
    setError(null);
    setPhase('moving');
    setSending(false);
    setProgress('Preparing');
    try {
      await held.call<'files'>({ type: 'files', files: await loadV1ProvingFiles() });
      while (left.length > 0) {
        const [item, ...rest] = left;
        setSending(false);
        const outcome = await confirmOne(held, item, review, session);
        if (outcome === 'gone' || !alive.current || worker.current !== held) return;
        if (typeof outcome === 'object') { stop([{ ...item, quote: outcome.quote }, ...rest], outcome.why); return; }
        dropDeposit(item.deposit);
        if (item.amount < item.deposit.value) partial.current.add(item.deposit.chainId);
        left = rest;
        if (left.length > 0 && outcome === 'unclear') {
          setError('Check your wallet for the last transaction before you migrate the rest.');
          break;
        }
        if (left.length > 0) setReview({ ...review, items: left });
      }
      setReview(null);
      setPhase('list');
    } catch (err) {
      // Started over while the wallet was still asking: there is no review to go back to.
      if (!alive.current || worker.current !== held) return;
      if (err instanceof OneStepUnavailable) setOneStepAnswer('refused');
      stop(left, errorText(err));
    }
  }, [config, confirmOne, dropDeposit, review]);

  const clearError = useCallback(() => setError(null), []);
  const back = useCallback(() => { setError(null); setReview(null); setPhase('list'); }, []);

  const oneTime = useMemo(() => ({
    unlock: unlockOneTime,
    has: async (chainId: number, of: Address) => worker.current !== null && held().call<'one-time-has'>({ type: 'one-time-has', chainId, address: of }),
    sign: async (chainId: number, of: Address, tx: OneTimeTx) => held().call<'one-time-sign'>({ type: 'one-time-sign', chainId, address: of, tx }),
  }), [held, unlockOneTime]);
  /** The account here that the open v1 account makes. It is not tied to the wallet that signed in to v1. */
  const v2Key = useCallback(async () => held().call<'v2-key'>({ type: 'v2-key' }), [held]);
  const signRegistration = useCallback(async (registration: KeyRegistration) => (
    held().call<'v2-register'>({ type: 'v2-register', registration })), [held]);

  /** Ends the worker, and the phrase with it. */
  const forget = useCallback(() => {
    dropSignIn();
    worker.current?.close();
    worker.current = null;
    setFound({});
    setReview(null);
    setError(null);
    setOneStepAnswer(null);
    setPhase('phrase');
  }, [dropSignIn]);

  return {
    views, feedFailed: unread.length === v1MoveChains().length && unread.every((chain) => chain.failed),
    phase, progress, sending, expected, error, deposits, needsKeyUpdate, unread, review, source, oneStepAnswer,
    signing, signInError, signIn, cancelSignIn: dropSignIn, clearError, open, quote, quoteOwn, confirm, back, forget, v2Key, signRegistration, oneTime,
  };
}
