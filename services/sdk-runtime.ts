// One async entry keeps shared SDK dependencies out of the initial web bundle.
// Application callers import this module dynamically; workers keep their own entry.
export * from './sdk-setup';
export { createPoolSession } from './pool-session-service';
export type { CreatePoolSessionParams } from './pool-session-service';
export { utils, PaymentRequestStorageAdapter, MAX_BATCH, selectNotesForFullWithdraw, CryptoService } from '@privacy-pools-v2/sdk';
// Thrown by the relayed-transfer recipient builder exactly as prepareTransfer threw them.
export { PaymentRequestExpired, RecipientViewingKeyUnregistered } from '@privacy-pools-v2/sdk';
// The redeposit leg of a conversion into a yield pool: sizes the shares from
// the swap-output budget and encodes the share's PPRouter deposit. Reached
// through this module so services keep the SDK (and snarkjs) off page load.
export { prepareYieldSwapDeposit, CROSS_CHAIN_DEPOSIT_RATE_HEADROOM_PPM } from '@privacy-pools-v2/sdk';
export { buildPoseidon, buildBabyjub } from 'circomlibjs';
export { groth16 } from 'snarkjs';
// Yield earned (hooks/use-yield-earned.ts): reduces the event snapshot PoolsProvider
// already holds to the pool events the SDK's compute reads. No I/O.
export { yieldEarnedEventsFromSnapshot, computeYieldEarned, noteTimestamp } from '@privacy-pools-v2/sdk';
// Points (hooks/use-points.ts): pure accrual over the local note set. No I/O.
export { computePoints, epochParamsFromRateLeaves, liveEpochParams } from '@privacy-pools-v2/sdk';

// Both SDKs use the same proving libraries. A separate async Stellar bundle
// would move them into the common script on every page. Evaluate Stellar only
// on its first use and retain the package's ESM entry through the re-export.
export function getStellarSdk(): typeof import('@privacy-pools-v2/stellar-sdk') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- delay evaluation without creating another async Metro chunk
  const module = require('./stellar/stellar-sdk-module') as typeof import('./stellar/stellar-sdk-module');
  return module.stellarSdk;
}
