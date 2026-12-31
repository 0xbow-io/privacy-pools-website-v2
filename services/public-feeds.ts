import { FEED_PORTFOLIO_PRICES, fetchRecentPortfolioPrices } from '@/services/recent-portfolio-prices';
import { FEED_PROTOCOL_TVL, loadProtocolTvlPages } from '@/services/protocol-tvl-history';
import { feedSwapPreviewConfig, SWAP_PREVIEW_CONFIG_INTERVAL_MS } from '@/services/swap-preview-config';
import { fetchSwapPreviewConfigs } from '@/services/swap-preview-config-feed';
import { readKeystoreRegistries } from '@/services/keystore-registries-read';
import { BULK_REGISTRY_INTERVAL_MS, refreshBulkKeystoreRegistry } from '@/services/keystore-bulk-feed';
/**
 * THE list of public feeds this app fetches.
 *
 * Static on purpose, and that is the whole design. A feed declared here is
 * attempted by every client that loads the app, targeting the same wall-clock
 * grid, whatever the user then does — so asking for the all-chains
 * assets-stats stops meaning "this user opened Explore", and "this client
 * went quiet for forty seconds" stops meaning "this user was signing a
 * withdrawal". The yield feeds joined them on 2026-09-21: the rate history and
 * deposit facts had exactly one trigger in the app, expanding a position's
 * yield row, so the request announced that expansion and the chain it was on.
 * Everything else still says what it always said (the activity feeds still
 * pause for transactions — see the ratchet in
 * services/__tests__/no-activity-correlated-polling.test.ts), and migrating
 * one means moving its definition here, not wrapping its useQuery.
 *
 * Adding a feed here costs every user a request they may not need. That is the
 * trade: a request set that varies per session is a fingerprint, and a request
 * set that is a build constant removes that choice from the session.
 * Stellar testnet is enabled in staging; other environments retain the
 * page-load opt-in, avoiding its public RPC for visitors who have not enabled it.
 * Its cadence is still independent of actions within the session. Only CALLER-INDEPENDENT data belongs here:
 * the zero-argument signature does not prevent a closure from capturing user
 * state, so definitions need review.
 *
 * See services/public-feed-scheduler.ts for the timing argument in full.
 *
 * APP-ONLY MODULE. It reaches config/chains and config/tokens through the
 * price service, which a bun test cannot import (react-native). Read feed keys
 * from here in components; never import this from a test.
 */
import apiClient from '@/services/api-client';
import { isDebugModeActive } from '@/components/debug-provider';
import { publicFeeds } from '@/services/public-feed-scheduler';
import { aspBackoff, probeAsp, startAspRequests, stopAspRequests } from '@/services/egress-fetch';
import { ASP_BACKOFF_PROBE_MS } from '@/services/asp-backoff';
import type {
  AssetsStatsResponse,
  EntrypointsResponse,
  GlobalStatistics,
  PpUsdcRateHistoryResponse,
  PpUsdcVaultMetricsResponse,
  TokenPricesResponse,
  YieldDepositsResponse,
} from '@/services/api-types';
import type { YieldFeedResult } from '@/services/yield-feeds';
import {
  feedPpUsdcVaultMetrics,
  feedYieldDeposits,
  feedYieldRateHistory,
  fetchPpUsdcVaultMetricsFeed,
  fetchYieldDepositsFeed,
  fetchYieldRateHistoryFeed,
  RATE_HISTORY_INTERVAL_MS,
  YIELD_DEPOSITS_INTERVAL_MS,
} from '@/services/yield-feed-grid';
import { getConfiguredYieldDeployments, getPinnedYieldDeployments } from '@/config/yield';
import { refreshYieldVaultChecks } from '@/services/yield-vault-check';
import { getAllPrices, getTokenPrices } from '@/services/price-service';
import { getChainConfig, STELLAR_OPT_IN, supportedEvmChainIds } from '@/config/chains';
import {
  feedLabelDecisions,
  LABEL_DECISIONS_INTERVAL_MS,
  LABEL_DECISIONS_MAX_AGE_MS,
  type LabelDecisions,
} from '@/services/label-decision-feed';
import {
  ASP_PUBLIC_KEY_INTERVAL_MS,
  ASP_PUBLIC_KEY_RETRY_MS,
  ASSOCIATION_SET_INTERVAL_MS,
  FEED_ASP_PUBLIC_KEY,
  feedAssociationSet,
  fetchAspPublicKey,
  fetchPoolLabelDecisions,
  refreshPoolAssociationSet,
} from '@/services/public-asp-cache';
import {
  EVENT_SNAPSHOT_INTERVAL_MS,
  feedEventSnapshot,
  feedPoolLeaves,
  POOL_LEAVES_INTERVAL_MS,
  refreshPoolEventSnapshot,
  refreshPoolLeaves,
} from '@/services/snapshot-source';
import {
  FULL_RESYNC_INTERVAL_MS,
  refreshViewingKeyRegistry,
  VIEWING_KEY_REGISTRY_MAX_AGE_MS,
  VIEWING_KEY_REGISTRY_RETRY_MS,
  type SyncOutcome,
} from '@/services/viewing-key-cache';
import {
  NULLIFYING_KEY_HASH_INTERVAL_MS,
  NULLIFYING_KEY_HASH_MAX_AGE_MS,
  NULLIFYING_KEY_HASH_RETRY_MS,
  syncNullifyingKeyHashes,
  type NullifyingKeyHashSyncOutcome,
} from '@/services/nullifying-key-hash-cache';
import { feedKeystoreRoot, KEYSTORE_ROOT_INTERVAL_MS, refreshKeystoreRoot } from '@/services/keystore-root-feed';
import { ASP_URL, LEGACY_CONFIG } from '@/config/env';
import {
  feedLifiVerifiedTokens,
  fetchLifiVerifiedTokens,
  LIFI_VERIFIED_TOKENS_INTERVAL_MS,
} from '@/services/lifi-token-list';
import { STELLAR_TESTNET_ID } from '@/config/stellar-deployment';
import { fetchStellarFees, fetchStellarDepositVettingFee } from '@/services/stellar/stellar-fee-feed';
import { FEED_STELLAR_DEPOSIT_FEE, FEED_STELLAR_FEES, STELLAR_FEE_INTERVAL_MS } from '@/services/stellar-fee-estimate';
import { fetchGasPrice } from '@/services/gas-price';
import { POINTS_ENABLED } from '@/config/points';
import { feedPointsEpochs, fetchPointsFeed, POINTS_FEED_INTERVAL_MS, type PointsFeedValue } from '@/services/points-feed';
import { feedGasPrice, GAS_PRICE_INTERVAL_MS } from '@/services/transfer-fee-estimate';
import { WALLET_TOKEN_MAINNET_IDS } from '@/services/wallet-tokens';
import {
  ASSET_STATISTICS_INTERVAL_MS,
  feedAssetStatistics,
  fetchAssetStatisticsFeed,
  type AssetStatisticsByToken,
} from '@/services/asset-statistics-feed';
import {
  FEED_SHARE_RATE_BOOK,
  FEED_SHARE_RATES,
  SHARE_RATE_INTERVAL_MS,
  fetchShareRateBook,
  fetchShareRates,
} from '@/services/share-rate-feed';

/** One minute, the cadence the hand-rolled queries already used. */
const MINUTE = 60_000;
// Snapshot at page load: enabling debug or changing networks later cannot start polling.
export const STELLAR_FEED_ENABLED = !!getChainConfig(STELLAR_TESTNET_ID) && (STELLAR_OPT_IN || isDebugModeActive());

export const FEED_ASSETS_STATS_ALL = 'assets-stats:all';
export const FEED_GLOBAL_STATISTICS = 'global-statistics';
export const FEED_ENTRYPOINTS = 'entrypoints';
/** Keyed by chain because prices are per-chain; the chain is a build constant. */
export const feedTokenPrices = (chainId: number | string) => `token-prices:${chainId}`;
export const feedPriceMap = (chainId: number | string) => `price-map:${chainId}`;
export const feedViewingKeyRegistry = (chainId: number | string) => `viewing-key-registry:${chainId}`;
export const feedYieldVaultCheck = (chainId: number | string) => `yield-vault-check:${chainId}`;
export const feedNullifyingKeyHashRegistry = (chainId: number | string) => `nullifying-key-hash-registry:${chainId}`;

let unsubscribeBackoff: (() => void) | undefined;

/**
 * Declare every public feed and begin the cadence.
 *
 * Called from the app root. Repeated starts are idempotent; an effect cleanup
 * followed by a restart resumes the grid without another bootstrap attempt.
 * Replacing the scheduler module during development creates a new instance;
 * Fast Refresh module replacement is not a production traffic guarantee.
 */
export function startPublicFeeds(): void {
  // This module owns the complete feed list. Fast Refresh can replace its
  // declarations while the scheduler and its cached data are still mounted.
  if (publicFeeds.registered().length === 0) {
    // A known supported endpoint owns recovery, never a caller racing for a
    // probe slot (which leaked user intent and let 404 feeds monopolise it).
    publicFeeds.register({
      key: 'asp-backoff-probe',
      intervalMs: ASP_BACKOFF_PROBE_MS,
      fetch: () => probeAsp(ASP_URL),
    });
    // Daily campaign prices are public and paginated from the same origin on every production client.
    // Neither the connected identity, deposit date, holdings nor the chart controls select a request.
    if (supportedEvmChainIds.includes(1) || supportedEvmChainIds.includes(11155111)) {
      publicFeeds.register({ key: FEED_PROTOCOL_TVL, intervalMs: 24 * 60 * MINUTE,
        fetch: () => loadProtocolTvlPages(since => apiClient.getProtocolTvlHistory(1, since)) });
    }
    if (supportedEvmChainIds.includes(1)) {
      publicFeeds.register({ key: FEED_PORTFOLIO_PRICES, intervalMs: 24 * 60 * MINUTE, retryMs: 15 * MINUTE, retryOnError: true, fetch: fetchRecentPortfolioPrices });
    }
    // All configured shares, held or not. UI cache reads cannot schedule RPCs.
    publicFeeds.register({ key: FEED_SHARE_RATE_BOOK, intervalMs: SHARE_RATE_INTERVAL_MS, fetch: fetchShareRateBook });
    publicFeeds.register({ key: FEED_SHARE_RATES, intervalMs: SHARE_RATE_INTERVAL_MS, fetch: fetchShareRates });
    publicFeeds.register<AssetsStatsResponse>({
      key: FEED_ASSETS_STATS_ALL,
      // Explore's TVL / APY / 24h growth. The server's figures move hourly
      // (growth24h is a day-long window), so two minutes is plenty.
      intervalMs: 2 * MINUTE,
      // The only source of Explore's summary and pool table: a failed first
      // load retries on a 30s grid instead of leaving them empty until the
      // next tick.
      retryMs: 30_000,
      // 'all' is a supported scope, so this is one request for every chain and
      // the same request for every user. It used to run only while the Explore
      // page was mounted, which made its presence a statement about which page
      // this client was looking at.
      fetch: () => apiClient.getAssetsStats('all'),
    });
    publicFeeds.register<GlobalStatistics>({
      key: FEED_GLOBAL_STATISTICS,
      // Landing-page totals. Nothing is decided from them; two minutes.
      intervalMs: 2 * MINUTE,
      // Its error reaches the same pages, so a failed first load retries too.
      retryMs: 30_000,
      // Protocol-wide totals with no chain breakdown and no caller scope. It
      // used to stop polling while a transaction was in flight, which told the
      // ASP exactly when this client was signing one.
      fetch: () => apiClient.getGlobalStatistics(),
    });
    // Both of these used to have NO interval at all: they refreshed on mount,
    // on window focus, and on a cache invalidation. Focus is the problem. The
    // withdrawal flow sends the user to their wallet to sign and back, and
    // coming back refetches every stale query — a burst bracketing the exact
    // signing moment. The entrypoints feed's own cache was 60s and a signing
    // round trip routinely exceeded that, so it really did reach the network.
    publicFeeds.register<EntrypointsResponse>({
      key: FEED_ENTRYPOINTS,
      // Changes only when a pool is deployed. Each tick refetches, and the
      // client's entrypoints TTL (services/api-client.ts) outlasts the period,
      // so while the grid runs no other caller fetches it.
      intervalMs: 5 * MINUTE, // ENTRYPOINTS_GRID_MS in services/api-client.ts
      fetch: () => apiClient.getEntrypoints({ refresh: true }),
    });
    // The ASP's public key, which a deposit's ASP ciphertext is sealed to.
    // Fetched as a deposit was being prepared, it announced the deposit.
    publicFeeds.register<string>({
      key: FEED_ASP_PUBLIC_KEY,
      intervalMs: ASP_PUBLIC_KEY_INTERVAL_MS,
      retryMs: ASP_PUBLIC_KEY_RETRY_MS,
      fetch: fetchAspPublicKey,
    });
    // Stellar is enabled in staging or by opt-in; the feed set stays fixed for this page load.
    if (STELLAR_FEED_ENABLED) {
      publicFeeds.register({
        key: FEED_STELLAR_FEES,
        intervalMs: STELLAR_FEE_INTERVAL_MS,
        maxAgeMs: 2 * STELLAR_FEE_INTERVAL_MS,
        fetch: fetchStellarFees,
      });
      publicFeeds.register({
        key: FEED_STELLAR_DEPOSIT_FEE,
        intervalMs: STELLAR_FEE_INTERVAL_MS,
        maxAgeMs: 2 * STELLAR_FEE_INTERVAL_MS,
        fetch: fetchStellarDepositVettingFee,
      });
    }
    // Register a fixed scope set so chain selection never starts a new feed.
    // Raw and mapped views share the same cached, in-flight price response.
    for (const chainId of supportedEvmChainIds) {
      publicFeeds.register({ key: feedSwapPreviewConfig(chainId), intervalMs: SWAP_PREVIEW_CONFIG_INTERVAL_MS, fetch: () => fetchSwapPreviewConfigs(chainId) });
      // The chain's gas price, from which the relayer's transfer fee is
      // estimated (services/transfer-fee-estimate.ts). One parameterless RPC
      // read per chain: the relayer is never asked, so its load does not
      // grow with the number of open tabs.
      publicFeeds.register<bigint>({
        key: feedGasPrice(chainId),
        intervalMs: GAS_PRICE_INTERVAL_MS,
        fetch: () => fetchGasPrice(chainId),
      });
      publicFeeds.register<TokenPricesResponse>({
        key: feedTokenPrices(chainId),
        intervalMs: 5 * MINUTE,
        fetch: () => getTokenPrices(String(chainId)),
      });
      publicFeeds.register<Record<string, number>>({
        key: feedPriceMap(chainId),
        intervalMs: 5 * MINUTE,
        fetch: () => getAllPrices(String(chainId)),
      });
      // The pool's state and keystore leaves, which every spend proof is built
      // against. Fetched while the proof was being prepared, they put a
      // request on the wire at the moment of the spend; the proof now reads
      // this copy and sweeps the blocks above it over RPC. A legacy build
      // scans its old pool's leaves from RPC and needs none.
      if (!LEGACY_CONFIG) {
        publicFeeds.register<string>({
          key: feedPoolLeaves(chainId),
          intervalMs: POOL_LEAVES_INTERVAL_MS,
          fetch: async () => (await refreshPoolLeaves(chainId)).snapshotBlockNumber,
        });
      }
      // The keystore-root health check: does the keystore leaf set a proof
      // would be built from reproduce the chain's Keystore.currentRoot()? If
      // the ASP's copy is behind, the leaves are rebuilt from chain events and
      // held (services/keystore-root-guard.ts). Public, argument-free reads on
      // the grid, so neither the check nor the repair is ever timed by a
      // withdrawal or an exit.
      if (!LEGACY_CONFIG) {
        publicFeeds.register<string>({
          key: feedKeystoreRoot(chainId),
          intervalMs: KEYSTORE_ROOT_INTERVAL_MS,
          fetch: () => refreshKeystoreRoot(chainId),
        });
      }
      // The ASP's rejected / poi-required decisions. On the grid because the
      // alternative was fetching them inside witness construction, which put
      // two requests on the wire immediately before every relayed spend. The
      // payloads measured 411 and 13 bytes on prod, so the fixed cadence is
      // cheaper than the polling it replaces.
      publicFeeds.register<LabelDecisions>({
        key: feedLabelDecisions(chainId),
        intervalMs: LABEL_DECISIONS_INTERVAL_MS,
        retryMs: 30_000,
        // Past this a spend is refused, so a tab coming back from idle (or
        // out of an ASP backoff) refreshes these at once instead of showing
        // "unavailable" until the next instant.
        maxAgeMs: LABEL_DECISIONS_MAX_AGE_MS,
        fetch: () => fetchPoolLabelDecisions(chainId),
      });
      // The association set's root, and its leaves when the root moved. Both
      // used to be pulled by whoever read them first: a 60s probe keyed to the
      // chain the user had selected, every discovery pass, and witness
      // construction, which put a root probe on the wire as a spend was being
      // proved. A legacy build reads its frozen set by id and needs none.
      if (!LEGACY_CONFIG) {
        publicFeeds.register<string | null>({
          key: feedAssociationSet(chainId),
          intervalMs: ASSOCIATION_SET_INTERVAL_MS,
          // A spend cannot be proved without the set: retry a failed first load on
          // a 30s grid (still wall-clock, nothing about the user) until it lands.
          // Was 15s: root + leaves x 7 chains = 56 requests a minute while the
          // ASP was failing, which kept a throttle from ever clearing.
          retryMs: 30_000,
          fetch: () => refreshPoolAssociationSet(chainId),
        });
      }
      // The vault metrics feed. Registered for EVERY supported chain, not only
      // the ones with a yield deployment configured: which chains this client
      // asks about is itself a statement. The chains share one request that
      // names none of them; when it fails, each chain asks its own route and a
      // dormant one answers a 404. Small (737 bytes on mainnet) and the
      // headline APY, so it refreshes on the faster grid the other small feeds
      // use. The rate history is read per share further down.
      publicFeeds.register<YieldFeedResult<PpUsdcVaultMetricsResponse>>({
        key: feedPpUsdcVaultMetrics(chainId),
        intervalMs: 5 * MINUTE,
        fetch: () => fetchPpUsdcVaultMetricsFeed(chainId),
      });
      // The viewing-key registry's full re-pull (services/viewing-key-cache.ts
      // FULL_RESYNC_INTERVAL_MS). Used to fire from `lookupViewingKey` on a
      // recipient's first cache miss each minute, which meant the request's
      // TIMING announced the moment a user checked a recipient even though
      // the bulk payload hides the address. On the grid instead: the same
      // request, on the same schedule, whether or not anyone looked anything
      // up (review of #130). `refreshViewingKeyRegistry` is itself throttled
      // to the same interval, so an extra tick before that window elapses is
      // a cheap no-op read, not a second request.
      const chainKeystoreAddress = LEGACY_CONFIG?.keystore ?? getChainConfig(chainId)?.contracts?.keystoreAddress;
      publicFeeds.register<string>({
        key: `bulk-keystore-registry:${chainId}`,
        intervalMs: BULK_REGISTRY_INTERVAL_MS,
        fetch: () => refreshBulkKeystoreRegistry(chainId, chainKeystoreAddress),
      });
      publicFeeds.register<SyncOutcome>({
        key: feedViewingKeyRegistry(chainId),
        intervalMs: FULL_RESYNC_INTERVAL_MS,
        // A write refuses ("still syncing") once the full pull is older than
        // VIEWING_KEY_REGISTRY_MAX_AGE_MS or the last one failed. So a failed
        // pull retries on the 30s grid, and a tab back from idle refreshes at
        // once. The window less one interval: a tick inside the throttle is a
        // no-op success, so the grid's own stamp can run up to one interval
        // ahead of the real pull.
        retryMs: VIEWING_KEY_REGISTRY_RETRY_MS,
        retryOnError: true,
        maxAgeMs: VIEWING_KEY_REGISTRY_MAX_AGE_MS - FULL_RESYNC_INTERVAL_MS,
        fetch: async () => {
          const outcome = await refreshViewingKeyRegistry(chainId, chainKeystoreAddress, readKeystoreRegistries);
          // A 404 (feed not deployed) or a disabled build is not retried.
          if (!outcome.ok && outcome.reason !== 'not-deployed' && outcome.reason !== 'disabled') {
            throw new Error(`viewing-keys sync failed: ${outcome.reason}`);
          }
          return outcome;
        },
      });
      // The nullifying-key-hash registry (services/nullifying-key-hash-cache.ts).
      // The keystore identity check at sign-in and before a deposit reads this
      // local copy instead of asking the chain RPC about the user's own
      // account; pulled here so its timing is the grid's, not the sign-in's.
      publicFeeds.register<NullifyingKeyHashSyncOutcome>({
        key: feedNullifyingKeyHashRegistry(chainId),
        intervalMs: NULLIFYING_KEY_HASH_INTERVAL_MS,
        // A failed pull retries on the short grid so a write waiting on a
        // current registry is not left for a whole window. A 404 (feed not
        // deployed on this ASP) is not retried.
        retryMs: NULLIFYING_KEY_HASH_RETRY_MS,
        retryOnError: true,
        // Past this a registry miss stops answering and writes refuse, so a
        // tab back from idle (or out of an ASP backoff) refreshes at once.
        maxAgeMs: NULLIFYING_KEY_HASH_MAX_AGE_MS,
        fetch: async () => {
          const outcome = await syncNullifyingKeyHashes(chainId, chainKeystoreAddress, undefined, undefined, readKeystoreRegistries);
          if (!outcome.ok && outcome.reason !== 'not-deployed') throw new Error(`nullifying-key-hashes sync failed: ${outcome.reason}`);
          return outcome;
        },
      });
      // Yield earned (services/yield-earned.ts). For every chain this build
      // configures a yield deployment on: the whole deposits feed, and the
      // rate history of EVERY configured share there. The list comes from
      // build config (flags + deployment table, never the on-chain probe and
      // never the wallet), so it is the same for every client of this build.
      // Nothing reads these except by the grid's cache: the portfolio cannot
      // start, stop or re-key them.
      // Points (services/points-feed.ts): the pool's published epochs and their
      // rate tables, for every chain whatever the wallet holds. A balance is
      // computed locally from them; nothing about it is asked of the ASP.
      if (POINTS_ENABLED) {
        publicFeeds.register<YieldFeedResult<PointsFeedValue>>({
          key: feedPointsEpochs(chainId),
          intervalMs: POINTS_FEED_INTERVAL_MS,
          fetch: () => fetchPointsFeed(chainId),
        });
      }
      // Whether the configured vaults exist and match their router. Needed by a
      // shield for someone else, which runs without a session: read here, the
      // check says nothing about who is about to shield, or on which network.
      if (getConfiguredYieldDeployments(chainId).length > 0) {
        publicFeeds.register<number>({
          key: feedYieldVaultCheck(chainId),
          intervalMs: 5 * MINUTE,
          retryMs: 30_000,
          fetch: () => refreshYieldVaultChecks(chainId),
        });
      }
      const yieldShares = getPinnedYieldDeployments(chainId).map((d) => d.ppUSDC.toLowerCase());
      if (yieldShares.length > 0) {
        publicFeeds.register<YieldFeedResult<YieldDepositsResponse>>({
          key: feedYieldDeposits(chainId),
          intervalMs: YIELD_DEPOSITS_INTERVAL_MS,
          fetch: () => fetchYieldDepositsFeed(chainId),
        });
        for (const share of new Set(yieldShares)) {
          publicFeeds.register<YieldFeedResult<PpUsdcRateHistoryResponse>>({
            key: feedYieldRateHistory(chainId, share),
            intervalMs: RATE_HISTORY_INTERVAL_MS,
            fetch: () => fetchYieldRateHistoryFeed(chainId, share),
          });
        }
      }
    }

    const poolDataChains = STELLAR_FEED_ENABLED ? [...supportedEvmChainIds, STELLAR_TESTNET_ID] : supportedEvmChainIds;
    for (const chainId of poolDataChains) {
      // Per-asset statistics for every catalogued asset of the chain. The pool
      // page fetched its own asset's when it opened, which said which page this
      // client had just opened and, in the X-Asset header, which asset.
      publicFeeds.register<AssetStatisticsByToken>({
        key: feedAssetStatistics(chainId),
        intervalMs: ASSET_STATISTICS_INTERVAL_MS,
        fetch: () => fetchAssetStatisticsFeed(chainId),
      });
      // The pool's event snapshot: the whole payload once at page load, a
      // delta on each instant after it (services/snapshot-source.ts). On the
      // grid because every reader used to pull it on its own clock, and some
      // of those clocks were the user's: a spend being prepared, a deposit
      // confirming, a claim being pasted. Readers only ever read the copy.
      publicFeeds.register<string>({
        // Retry a missing first snapshot on the public grid, including for signed-out
        // visitors. A timed-out bootstrap otherwise stalls discovery for two minutes.
        key: feedEventSnapshot(chainId),
        intervalMs: EVENT_SNAPSHOT_INTERVAL_MS,
        retryMs: 30_000,
        fetch: async () => (await refreshPoolEventSnapshot(chainId)).snapshotBlockNumber,
      });
    }
    // LiFi's verified token list, the Shield pay picker's spam signal next to
    // Alchemy's price. Fetched when the Shield tab opened, it said "this user
    // is about to deposit" to LiFi; here every client asks for every mainnet
    // this build lists wallet tokens on.
    for (const chainId of WALLET_TOKEN_MAINNET_IDS) {
      publicFeeds.register<Set<string>>({
        key: feedLifiVerifiedTokens(chainId),
        intervalMs: LIFI_VERIFIED_TOKENS_INTERVAL_MS,
        fetch: () => fetchLifiVerifiedTokens(chainId),
      });
    }
  }
  // Recovery refreshes stale decisions and missing proof inputs, all chains.
  // Healthy feeds keep their grid; user activity cannot trigger this callback.
  unsubscribeBackoff ??= aspBackoff.onWindowEnd(() => publicFeeds.refreshStale());
  startAspRequests();
  publicFeeds.start();
}

export function stopPublicFeeds(): void {
  publicFeeds.stop();
  unsubscribeBackoff?.();
  unsubscribeBackoff = undefined;
  stopAspRequests();
}
