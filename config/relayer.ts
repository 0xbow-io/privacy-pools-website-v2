import type { Address, Hex } from '@/services/sdk-types';
import { SEPOLIA_POOL_ADDRESS } from '@/config/env';
import {
  CURRENT_RELAY,
  CURRENT_RELAYER_SIGNER,
  RELAY_PROCESSOR_BY_VAULT,
  resolveSepoliaRelayerBaseUrl,
} from '@/config/relayer-eras';
import { ACTIVE_DEPLOYMENTS_BY_CHAIN } from '@/config/environments';

// `PoolVault.transact` enforces `_transactParams.processor == msg.sender`
// (PoolVault.sol:143), and the proof's context binds those params, so the
// frontend must bind the proof to whichever address actually posts the tx —
// bind the wrong one and it reverts in verification with
// PoolVault_ProofContextMismatch().
//
// ⚠️ The transfer processor is RELAYER-VERSION-DEPENDENT and has flipped twice.
// The 0xbow relayer backend routes the two relayed flows through DIFFERENT
// on-chain callers (see relayer `evm.chain.service.ts`):
//
//   transfers + payment fulfillment  (sdkTransfer → simulateAndWriteRelayTransfer):
//     relayer signer EOA → PoolVault.transact DIRECTLY
//     on-chain msg.sender = the signer EOA  ⇒  processor = signer EOA.
//
//   withdrawals  (sdkWithdraw → simulateAndWriteRelay):
//     relayer signer EOA → PrivacyPoolRelay.relay(...) → PoolVault.transact
//     on-chain msg.sender = the PrivacyPoolRelay contract  ⇒  processor = relay contract.
//
// History: an earlier deployed relayer build routed transfers through the relay
// contract too (so this was briefly set to the relay contract). The relayer's
// "Transfer contract integration" (#181) moved transfers back to a direct
// PoolVault.transact (processor = signer EOA) and that build was deployed
// 2026-06-09. If transfers start reverting with PoolVault_ProofContextMismatch
// again, first check whether the relayer flipped the transfer route again.

// EOA the selected pool's relayer signs from on Sepolia (each era has its own
// relayer, see config/relayer-eras.ts). It is the on-chain caller for the
// TRANSFER route (direct PoolVault.transact), so it is the transfer processor.
// Also the default fee-recipient surfaced in the withdrawal review UI.
export const SEPOLIA_RELAYER_SIGNER_ADDRESS = (RELAY_PROCESSOR_BY_VAULT[SEPOLIA_POOL_ADDRESS.toLowerCase()]?.signer ??
  CURRENT_RELAYER_SIGNER) as Address;

// Resolve from the effective vault, including explicit env overrides, so the
// relay URL and proof processor always follow the same deployment as the pool.
const selectedRelayEra = RELAY_PROCESSOR_BY_VAULT[SEPOLIA_POOL_ADDRESS.toLowerCase()];

export const SEPOLIA_RELAY_PROCESSOR_ADDRESS = (selectedRelayEra?.relay ?? CURRENT_RELAY) as Address;

// Static member read — Metro only inlines static process.env.EXPO_PUBLIC_*
// access in the production web export (see config/sui-deployment.ts).
export const SEPOLIA_RELAYER_BASE_URL = resolveSepoliaRelayerBaseUrl(
  SEPOLIA_POOL_ADDRESS,
  process.env.EXPO_PUBLIC_SEPOLIA_RELAYER_URL,
);

// The current 0xbow relayer posts the TRANSFER route directly from the signer
// EOA (relayer "Transfer contract integration" #181, deployed 2026-06-09; and
// re-confirmed live 2026-06-30 in issue #217 — binding the relay contract
// reverts every relayed transfer with PoolVault_ProofContextMismatch). So
// transfers default to the signer EOA; an era can opt back into the relay
// contract only by explicitly setting transfersViaSignerEoa: false in the map.
export const SEPOLIA_TRANSFER_PROCESSOR_ADDRESS: Address =
  selectedRelayEra && selectedRelayEra.transfersViaSignerEoa === false
    ? SEPOLIA_RELAY_PROCESSOR_ADDRESS
    : SEPOLIA_RELAYER_SIGNER_ADDRESS;
export const SEPOLIA_WITHDRAWAL_PROCESSOR_ADDRESS: Address = SEPOLIA_RELAY_PROCESSOR_ADDRESS;

// Signers the selected era's relayer posted transfers from before its current
// one. Only for reading history: proofs bind SEPOLIA_TRANSFER_PROCESSOR_ADDRESS.
// Empty when the era routes transfers through the relay contract, since its
// signer was never the transfer caller then.
const SEPOLIA_PAST_TRANSFER_CALLERS: readonly string[] =
  selectedRelayEra && selectedRelayEra.transfersViaSignerEoa === false
    ? []
    : (selectedRelayEra?.pastSigners ?? []).map((a) => a.toLowerCase());

// ---------------------------------------------------------------------------
// Per-chain resolvers.
//
// The SEPOLIA_* constants above describe the ONE relayer Sepolia talks to. The
// environment deployments (prod pools in Prod, the whitelisted staging pools in
// Staging) each carry their OWN PrivacyPoolRelay and relayer, so anything that
// binds a proof processor must resolve it from the chain it is transacting on,
// through the ACTIVE environment's pins — never from a build-wide constant and
// never from the other environment's map (same chain ids, different pools).
// Sepolia (staging only) falls through to the constants.

/** WITHDRAWAL proof processor: the chain's PrivacyPoolRelay contract. */
export function getWithdrawalProcessorAddress(chainId: number): Address {
  const deployment = ACTIVE_DEPLOYMENTS_BY_CHAIN[chainId];
  // relay.POOL() == the vault was verified on-chain for every pinned
  // deployment (staging 2026-07-30, prod 2026-09-02), so a proof bound here
  // matches msg.sender.
  if (deployment) return deployment.relay as Address;
  return SEPOLIA_WITHDRAWAL_PROCESSOR_ADDRESS;
}

/**
 * TRANSFER proof processor: the relayer's signer EOA on the current relayer
 * routing. Pinned per deployment (recovered from the relayer's own fee
 * commitments; env-overridable per chain); if a build blanks the pin the relay
 * contract stands in, which is correct ONLY for a relayer build that routes
 * transfers through relay() (the pre-#181 behaviour).
 */
export function getTransferProcessorAddress(chainId: number): Address {
  const deployment = ACTIVE_DEPLOYMENTS_BY_CHAIN[chainId];
  if (deployment) return (deployment.relayerSigner ?? deployment.relay) as Address;
  return SEPOLIA_TRANSFER_PROCESSOR_ADDRESS;
}

/**
 * Was a Transacted log with this caller submitted on the relayer's TRANSFER
 * route (services/transact-shape.ts says why that matters)? False when the
 * chain's transfer and withdrawal processors are the same address, since the
 * caller then cannot tell the routes apart. On Sepolia the era's past signers
 * count too, so logs posted before a relayer signer rotation keep their route.
 */
export function isTransferRouteCaller(caller: unknown, chainId: number | undefined): boolean {
  // Snapshot data is not validated per field, and this runs during render.
  if (typeof caller !== 'string' || chainId === undefined) return false;
  const transfer = getTransferProcessorAddress(chainId).toLowerCase();
  const withdrawal = getWithdrawalProcessorAddress(chainId).toLowerCase();
  if (transfer === withdrawal) return false;
  const c = caller.toLowerCase();
  if (c === transfer) return true;
  if (chainId !== 11155111 || ACTIVE_DEPLOYMENTS_BY_CHAIN[chainId] || c === withdrawal) return false;
  return SEPOLIA_PAST_TRANSFER_CALLERS.includes(c);
}

/** The relayer's signer EOA — also the default fee receiver shown in review UIs. */
export function getRelayerSignerAddress(chainId: number): Address {
  const deployment = ACTIVE_DEPLOYMENTS_BY_CHAIN[chainId];
  if (deployment) return (deployment.relayerSigner ?? deployment.relay) as Address;
  return SEPOLIA_RELAYER_SIGNER_ADDRESS;
}

// Intent swaps (withdraw-and-swap) execute through a DEDICATED RelaySwaps
// contract — the relayer posts the swap route with `{ processor: RelaySwaps }`
// (relayer evm.chain.service.ts), and the SDK also uses this address as
// LiFi's `fromAddress` when quoting (the swap runs from the processor).
// Binding the transfer signer EOA or the PrivacyPoolRelay withdrawal
// contract here would produce proofs whose context can never match the
// on-chain caller (PoolVault_ProofContextMismatch after full proving) and
// quotes routed from the wrong initiator. No RelaySwaps is deployed on
// Sepolia yet, so this is env-driven and FAIL-CLOSED: unset ⇒ undefined ⇒
// the intent-swap feature stays dark even with EXPO_PUBLIC_INTENT_SWAPS=true
// (config/intent-swaps.ts gates on it). Do NOT default this to the
// withdrawal relay address — RelaySwaps is a different contract.
const swapProcessorEnv = process.env.EXPO_PUBLIC_SEPOLIA_SWAP_PROCESSOR_ADDRESS;
export const SEPOLIA_SWAP_PROCESSOR_ADDRESS: Address | undefined =
  swapProcessorEnv && /^0x[0-9a-fA-F]{40}$/.test(swapProcessorEnv.trim())
    ? (swapProcessorEnv.trim() as Address)
    : undefined;

// Ethereum MAINNET and OP RelaySwaps: the ACTIVE environment's deployment pins
// (`relaySwaps` in config/staging-deployments.ts or config/prod-deployments.ts).
// Staging mainnet is Daffy's 0x5f3927f2… (verified on-chain 2026-08-18), prod
// mainnet is 0xd0395c08… since the 2026-09-18 relayer redeploy (0x5936aEfB…
// before, verified 2026-09-02; the relayer publishes the live one), OP is
// staging-only (0x3b20f2df…, verified 2026-08-17). The env overrides live ON the
// records now (EXPO_PUBLIC_MAINNET_/OPTIMISM_SWAP_PROCESSOR_ADDRESS for staging,
// EXPO_PUBLIC_PROD_RELAY_SWAPS_ADDRESS for prod), so a build carrying the
// staging override can never re-point a prod proof at the staging processor
// (codex, 2026-09-02). Undefined when the active environment has no RelaySwaps
// on the chain: the feature then stays dark there.
export const MAINNET_SWAP_PROCESSOR_ADDRESS: Address | undefined =
  ACTIVE_DEPLOYMENTS_BY_CHAIN[1]?.relaySwaps as Address | undefined;
export const OPTIMISM_SWAP_PROCESSOR_ADDRESS: Address | undefined =
  ACTIVE_DEPLOYMENTS_BY_CHAIN[10]?.relaySwaps as Address | undefined;

// Shape we override on the SDK's `prepareWithdraw` result before handing
// it to `relayWithdrawal`. The SDK reads `selectedQuote.relayerInfo.processorAddress`
// when re-proving against the relayed route, so we have to rewrite the
// nested field, not just the top-level one. Structural (no index
// signatures) so the SDK's option interfaces, which carry extra fields,
// satisfy it.
type RelayerOptionWithProcessor = {
  processorAddress?: Address | Hex;
  selectedQuote: {
    relayerInfo: {
      processorAddress: Address | Hex;
    };
  };
};

/**
 * Rebind the SDK's chosen relayer-quote option to a specific on-chain
 * processor. The SDK accepts whatever the relayer backend reports in its
 * `/relayer/details` response; for withdrawals the relayer reports the
 * signer EOA (since that's the address it'll sign from), but the actual
 * on-chain `msg.sender` for `PoolVault.transact` will be the
 * `PrivacyPoolRelay` contract that wraps the call. Override before
 * `relayWithdrawal` so the proof binds to the correct processor.
 */
export function rebindProcessor<T extends RelayerOptionWithProcessor>(
  option: T,
  processor: Address,
): T {
  return {
    ...option,
    processorAddress: processor,
    selectedQuote: {
      ...option.selectedQuote,
      relayerInfo: {
        ...option.selectedQuote.relayerInfo,
        processorAddress: processor,
      },
    },
  };
}
