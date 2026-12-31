// Web Worker that holds the v1 recovery phrase, finds its deposits and proves
// one withdrawal. Built to public/v1-move-worker.js by
// scripts/build-v1-move-worker.mjs.
//
// It makes no network request: the page hands it the pools' public history, the
// approval list and the proving files. The phrase and every key made from it stay
// in this worker's memory and go when the page terminates it. Answers carry
// amounts and proofs, and errors are codes, so neither can quote a secret.
import {
  AccountService, calculateContext, generateMerkleProof, PrivacyPoolSDK,
  type AccountCommitment, type CircuitsInterface, type DataService, type Hash, type PoolAccount,
} from '@0xbow/privacy-pools-core-sdk';
import { mnemonicToAccount } from 'viem/accounts';
import { V1_CHAINS, V1_PROVING_FILES, v1PoolsOn } from '@/config/v1-move';
import { addAmbireDeposits, AMBIRE_CHAIN_ID, withdrawalSecrets } from '@/services/v1-move/ambire';
import { oneTimeAccounts, type OneTimeAccounts } from '@/services/v1-move/one-time';
import { treesMatch } from '@/services/v1-move/roots';
import { signKeyRegistration, v2KeyOf } from '@/services/v1-move/v2-key';
import { v1WalletPhrase } from '@/services/v1-move/wallet-seed';
import type {
  V1Deposit, V1Found, V1PoolHistory, V1ProvingFiles, V1WorkerErrorCode, V1WorkerRequest,
} from '@/services/v1-move/types';

// The v1 SDK logs as it works. Nothing in here may reach a console.
for (const level of ['log', 'info', 'debug', 'warn', 'error'] as const) console[level] = () => {};

class Failure extends Error {
  constructor(readonly code: V1WorkerErrorCode) { super(code); }
}

type Held = { service: AccountService; account: PoolAccount; scope: bigint; chainId: number };
const held = new Map<number, Held>();
let files: V1ProvingFiles | null = null;
let phrase: string | null = null;
let ids = 0;
let oneTime: OneTimeAccounts | null = null;
/** By chain, the label of every deposit the account ever made there, spent or not. */
const labels = new Map<number, bigint[]>();

const latest = (account: PoolAccount): AccountCommitment => account.children.at(-1) ?? account.deposit;
const spendable = (account: PoolAccount): boolean =>
  !account.ragequit && !account.isMigrated && latest(account).value > 0n;

/** The SDK's event source, answering from the history the page read. */
function eventSource(chainId: number, pools: V1PoolHistory[]): DataService {
  const byAddress = new Map(v1PoolsOn(chainId).map((pool) => [
    pool.pool.toLowerCase(), pools.find((history) => history.chainId === chainId && history.symbol === pool.symbol),
  ]));
  const at = (pool: { address: string }) => {
    const history = byAddress.get(pool.address.toLowerCase());
    if (!history) throw new Failure('history');
    return history;
  };
  return {
    getDeposits: async (pool: { address: string }) => at(pool).deposits,
    getWithdrawals: async (pool: { address: string }) => at(pool).withdrawals,
    getRagequits: async (pool: { address: string }) => at(pool).ragequits,
  } as unknown as DataService;
}

async function signIn({ signature, address, version }: Extract<V1WorkerRequest, { type: 'sign-in' }>) {
  const made = await v1WalletPhrase(signature, address, version);
  if (!made) throw new Failure('signature');
  return keep(made);
}

function keep(next: string) {
  try { mnemonicToAccount(next); } catch { throw new Failure('phrase'); }
  phrase = next;
  return null;
}

async function open({ chainId, pools, aspLeaves }: Extract<V1WorkerRequest, { type: 'open' }>): Promise<V1Found> {
  if (!phrase) throw new Failure('phrase');
  for (const [id, entry] of held) if (entry.chainId === chainId) held.delete(id);
  const known = v1PoolsOn(chainId);
  const { account: service, legacyAccount, errors } = await AccountService.initializeWithEvents(
    eventSource(chainId, pools),
    { mnemonic: phrase },
    known.map((pool) => ({
      chainId, address: pool.pool, scope: pool.scope as Hash, deploymentBlock: pool.deploymentBlock,
    })),
    { includeEmptyNodes: true },
  );
  if (errors.length > 0) throw new Failure('history');
  if (chainId === AMBIRE_CHAIN_ID) {
    const { entrypoint } = V1_CHAINS.find(({ id }) => id === chainId)!;
    await addAmbireDeposits(service, phrase, entrypoint, known.flatMap((pool) => {
      const history = pools.find((one) => one.chainId === chainId && one.symbol === pool.symbol);
      return history ? [{ ...history, scope: pool.scope }] : [];
    }));
  }
  const approved = new Set(aspLeaves);
  const deposits: V1Deposit[] = [];
  labels.set(chainId, known.flatMap((pool) => (service.account.poolAccounts.get(pool.scope as Hash) ?? []).map((account) => account.label)));
  for (const pool of known) {
    for (const account of service.account.poolAccounts.get(pool.scope as Hash) ?? []) {
      if (!spendable(account)) continue;
      const id = ids++;
      held.set(id, { service, account, scope: pool.scope, chainId });
      deposits.push({ id, chainId, symbol: pool.symbol, value: latest(account).value, approved: approved.has(account.label) });
    }
  }
  const legacy = [...(legacyAccount?.account.poolAccounts.values() ?? [])].flat();
  return { deposits, needsKeyUpdate: legacy.filter(spendable).length };
}

function openPhrase(): string {
  if (!phrase) throw new Failure('phrase');
  return phrase;
}

async function keepOneTime({ owner, signatures }: Extract<V1WorkerRequest, { type: 'one-time' }>) {
  const made = await oneTimeAccounts(owner, signatures);
  if (!made) throw new Failure('one-time');
  oneTime = made;
  return null;
}

function oneTimeAddress(id: number) {
  const entry = held.get(id);
  if (!entry || !oneTime) throw new Failure('worker');
  return oneTime(entry.chainId, entry.account.label).address;
}

/** The deposit is not stored anywhere, so it is found again by its address. */
function findOneTime(chainId: number, address: string) {
  for (const label of oneTime ? labels.get(chainId) ?? [] : []) {
    const account = oneTime!(chainId, label);
    if (account.address.toLowerCase() === address.toLowerCase()) return account;
  }
  return null;
}

function signOneTime({ chainId, address, tx }: Extract<V1WorkerRequest, { type: 'one-time-sign' }>) {
  const account = findOneTime(chainId, address);
  if (!account) throw new Failure('one-time');
  return account.signTransaction({ type: 'eip1559', chainId, ...tx });
}

async function sha256(data: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function setFiles(next: V1ProvingFiles) {
  for (const name of ['wasm', 'vkey', 'zkey'] as const) {
    if (await sha256(next[name]) !== V1_PROVING_FILES[name].sha256) throw new Failure('proof');
  }
  files = next;
  return null;
}

async function prove(request: Extract<V1WorkerRequest, { type: 'prove' }>) {
  const entry = held.get(request.id);
  if (!entry || !files) throw new Failure('worker');
  const note = latest(entry.account);
  if (request.amount <= 0n || request.amount > note.value) throw new Failure('proof');
  if (!request.aspLeaves.includes(note.label)) throw new Failure('not-approved');
  if (!request.leaves.includes(note.hash)) throw new Failure('stale');
  const state = generateMerkleProof(request.leaves, note.hash);
  const asp = generateMerkleProof(request.aspLeaves, note.label);
  if (state.root !== request.stateRoot || asp.root !== request.aspRoot) throw new Failure('stale');
  // The same nullifier every time for this note, so a second attempt cannot pay twice.
  const next = await withdrawalSecrets(entry.service, note);
  const { wasm, vkey, zkey } = files;
  const circuits = {
    getWasm: async () => wasm, getProvingKey: async () => zkey, getVerificationKey: async () => vkey,
  } as unknown as CircuitsInterface;
  try {
    const sdk = new PrivacyPoolSDK(circuits);
    const proof = await sdk.proveWithdrawal(note, {
      context: BigInt(calculateContext(request.withdrawal, entry.scope as Hash)),
      withdrawalAmount: request.amount,
      stateMerkleProof: state,
      aspMerkleProof: asp,
      stateRoot: state.root as Hash,
      stateTreeDepth: 32n,
      aspRoot: asp.root as Hash,
      aspTreeDepth: 32n,
      newSecret: next.secret,
      newNullifier: next.nullifier,
    });
    if (!await sdk.verifyWithdrawal(proof)) throw new Failure('proof');
    return { proof: proof.proof, publicSignals: proof.publicSignals };
  } catch {
    throw new Failure('proof');
  }
}

self.addEventListener('message', async (event: MessageEvent<V1WorkerRequest & { call: number }>) => {
  const request = event.data;
  const reply = (body: object) => (self as unknown as Worker).postMessage({ call: request.call, ...body });
  try {
    const result = request.type === 'open' ? await open(request)
      : request.type === 'phrase' ? keep(request.phrase)
      : request.type === 'sign-in' ? await signIn(request)
      : request.type === 'check' ? treesMatch(request.trees)
      : request.type === 'v2-key' ? await v2KeyOf(openPhrase())
      : request.type === 'v2-register' ? await signKeyRegistration(openPhrase(), request.registration)
      : request.type === 'one-time' ? await keepOneTime(request)
      : request.type === 'one-time-address' ? oneTimeAddress(request.id)
      : request.type === 'one-time-has' ? findOneTime(request.chainId, request.address) !== null
      : request.type === 'one-time-sign' ? await signOneTime(request)
      : request.type === 'files' ? await setFiles(request.files)
      : await prove(request);
    reply({ ok: true, result });
  } catch (error) {
    reply({ ok: false, code: error instanceof Failure ? error.code : 'worker' });
  }
});
