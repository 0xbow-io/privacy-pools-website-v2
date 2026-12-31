// Shapes shared by the v1 move screen and its worker. Everything crosses
// postMessage as a structured clone, so bigints and byte arrays travel as they are.
import type { V1Symbol } from '@/config/v1-move';
import type { KeyRegistration } from '@/services/v1-move/v2-key';
import type { V1SeedVersion } from '@/services/v1-move/wallet-seed';

export type V1DepositEvent = {
  depositor: string; commitment: bigint; label: bigint; value: bigint; precommitment: bigint;
  blockNumber: bigint; transactionHash: `0x${string}`; logIndex: number;
};
export type V1WithdrawalEvent = {
  withdrawn: bigint; spentNullifier: bigint; newCommitment: bigint;
  blockNumber: bigint; transactionHash: `0x${string}`;
};
export type V1RagequitEvent = {
  ragequitter: string; commitment: bigint; label: bigint; value: bigint;
  blockNumber: bigint; transactionHash: `0x${string}`;
};

/** One pool's whole public history, the same for every visitor. */
export type V1PoolHistory = {
  chainId: number;
  symbol: V1Symbol;
  deposits: V1DepositEvent[];
  withdrawals: V1WithdrawalEvent[];
  ragequits: V1RagequitEvent[];
  /** The pool's commitment tree, in insertion order. */
  leaves: bigint[];
};

/** Each pool's leaves beside the root the pool itself has at the same block. */
export type V1Trees = { leaves: bigint[]; root: bigint }[];

/** A deposit the opened v1 account owns. `id` means something only to the worker that made it. */
export type V1Deposit = { id: number; chainId: number; symbol: V1Symbol; value: bigint; approved: boolean };

/** What an account has left on one chain. */
export type V1Found = { deposits: V1Deposit[]; needsKeyUpdate: number };

export type V1ProvingFiles = { wasm: Uint8Array; vkey: Uint8Array; zkey: Uint8Array };

export type V1Withdrawal = { processooor: `0x${string}`; data: `0x${string}` };

export type V1Proof = {
  proof: { pi_a: string[]; pi_b: string[][]; pi_c: string[]; protocol?: string; curve?: string };
  publicSignals: string[];
};

/** Reasons the worker gives. A code, never the underlying message: that could quote a secret. */
export type V1WorkerErrorCode = 'one-time' | 'phrase' | 'signature' | 'history' | 'not-approved' | 'stale' | 'proof' | 'worker';

/** What a one-time address sends. The worker adds the chain and signs it. */
export type OneTimeTx = {
  to: `0x${string}`; value: bigint; data?: `0x${string}`; nonce: number;
  gas: bigint; maxFeePerGas: bigint; maxPriorityFeePerGas: bigint;
};

export type V1WorkerRequest =
  | { type: 'check'; trees: V1Trees }
  /** Checks the phrase and keeps it, in the worker only, for every `open` after it. */
  | { type: 'phrase'; phrase: string }
  /** The same, with the phrase made from a wallet signature. */
  | { type: 'sign-in'; signature: `0x${string}`; address: `0x${string}`; version: V1SeedVersion }
  /** Finds the account's deposits on one chain. */
  | { type: 'open'; chainId: number; pools: V1PoolHistory[]; aspLeaves: bigint[] }
  | { type: 'files'; files: V1ProvingFiles }
  /** The account key of the account here that this phrase makes. */
  | { type: 'v2-key' }
  /** Signs that account's registration, for any wallet to post. */
  | { type: 'v2-register'; registration: KeyRegistration }
  /** Keeps what makes the one-time addresses (one-time.ts), in the worker only. */
  | { type: 'one-time'; owner: `0x${string}`; signatures: readonly [`0x${string}`, `0x${string}`] }
  | { type: 'one-time-address'; id: number }
  /** Whether `address` is one of the open account's, for any deposit it ever made on the chain. */
  | { type: 'one-time-has'; chainId: number; address: `0x${string}` }
  | { type: 'one-time-sign'; chainId: number; address: `0x${string}`; tx: OneTimeTx }
  | {
    type: 'prove'; id: number; withdrawal: V1Withdrawal;
    /** How much of the deposit leaves v1. The rest stays there. */
    amount: bigint;
    leaves: bigint[]; aspLeaves: bigint[]; stateRoot: bigint; aspRoot: bigint;
  };

export type V1WorkerResults = {
  check: boolean;
  phrase: null;
  'sign-in': null;
  open: V1Found;
  files: null;
  'v2-key': { address: `0x${string}`; signature: `0x${string}` };
  'v2-register': `0x${string}`;
  'one-time': null;
  'one-time-address': `0x${string}`;
  'one-time-has': boolean;
  'one-time-sign': `0x${string}`;
  prove: V1Proof;
};
