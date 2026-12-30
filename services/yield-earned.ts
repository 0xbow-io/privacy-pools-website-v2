/**
 * Yield earned: the pure half. Maps what ppv2 already holds onto the inputs of
 * the SDK's `PoolSessionYieldEarned.compute` (v2-monorepo#431), and its answer
 * onto what the portfolio prints.
 *
 * WHERE THE INPUTS COME FROM. Nothing here fetches, and nothing the caller
 * hands in was fetched for this:
 *   - rate history per share and the deposits feed: the public-feed grid
 *     (services/yield-feed-grid.ts, registered in services/public-feeds.ts),
 *     read from its cache;
 *   - pool events: the ASP event snapshot PoolsProvider already polls;
 *   - the live rate: the one no-argument `exchangeRate()` the SDK's compute
 *     reads itself.
 * So no request carries or is timed by a commitment, a nullifier, a label or
 * which position the user is looking at.
 *
 * Pure: no client, no config, no clock. Bun tests import this directly.
 */
import { formatUnits } from 'viem';
import type {
  Address,
  EventSnapshotDrops,
  Hash,
  Hex,
  YieldDepositFact as SdkYieldDepositFact,
  YieldEarned,
  YieldEarnedEvents,
  YieldEarnedNote,
  YieldRateObservation,
  YieldRateSeries,
} from '@privacy-pools-v2/sdk';

import type {
  PpUsdcRateHistoryResponse,
  SnapshotDeposit,
  SnapshotRagequit,
  SnapshotTransact,
  YieldDepositsResponse,
} from '@/services/api-types';
import { displayFractionDigits, formatTokenBalance } from '@/services/token-format';
import type { YieldFeedResult } from '@/services/yield-feeds';

/** Key of one share position: chain + lowercased share address. */
export function yieldEarnedKey(chainId: number, share: string): string {
  return `${chainId}:${share.toLowerCase()}`;
}

/** What the portfolio keeps per share position. Never a note, never a commitment. */
export type YieldEarnedEntry =
  | {
      status: 'ok';
      /** `valueOut + heldUnderlyingNow - valueIn`, raw underlying units. */
      earnedTotal: bigint;
      /** The most `earnedTotal` can understate the true figure, raw underlying units. */
      maxUnderstatement: bigint;
      /** Decimals of the underlying the two figures are in. */
      assetDecimals: number;
      /**
       * Shares the compute found the wallet still holding, raw share units.
       * Zero against a row that holds shares means the compute ran before the
       * notes reached it: that 0 is "not yet", not a figure (yieldEarnedRow).
       */
      heldShares: bigint;
    }
  /** An input has not arrived yet (snapshot, a grid feed, the keys). Shimmer, then a figure. */
  | { status: 'loading'; reason: string }
  /** No figure will come from these inputs. "—", no animation. */
  | { status: 'unavailable'; reason: string };

export type YieldEarnedByShare = ReadonlyMap<string, YieldEarnedEntry>;

export const EMPTY_YIELD_EARNED: YieldEarnedByShare = new Map();

// ── Feeds -> SDK inputs ────────────────────────────────────────────────────

/**
 * A grid feed state as the compute's input:
 *   - `undefined`: not loaded yet, so do not compute (a null here would read as
 *     "the feed is not served" and turn into a confident "unavailable");
 *   - `null`: the ASP answered 404, the SDK's "feed not served";
 *   - the value otherwise.
 */
export function feedValue<T>(result: YieldFeedResult<T> | undefined): T | null | undefined {
  if (result === undefined) return undefined;
  return result.status === 'ok' ? result.value : null;
}

function isoToSeconds(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function toBigInt(value: string | null | undefined): bigint | null {
  if (value == null || !/^\d+$/.test(value)) return null;
  return BigInt(value);
}

/** Decimal or hex commitment to the canonical 32-byte hex the SDK types carry. */
function toPaddedHex(value: string): Hex | null {
  try {
    const n = BigInt(value);
    if (n < 0n) return null;
    return `0x${n.toString(16).padStart(64, '0')}` as Hex;
  } catch {
    return null;
  }
}

/** Cache the normalization of an immutable public feed page separately for each share. */
export function memoizeYieldFeed<T extends object, R>(
  normalize: (response: T | null, share: string) => R | null,
) {
  const byResponse = new WeakMap<T, Map<string, R | null>>();
  return (response: T | null, share: string): R | null => {
    if (!response) return null;
    let byShare = byResponse.get(response);
    if (!byShare) {
      byShare = new Map();
      byResponse.set(response, byShare);
    }
    const key = share.toLowerCase();
    const held = byShare.get(key);
    if (held !== undefined) return held;
    const value = normalize(response, key);
    byShare.set(key, value);
    return value;
  };
}

/**
 * One share's rate history as the SDK's `YieldRateSeries`, the same reduction
 * the SDK's own `HttpASPDataProvider.getYieldRateSeries` does. Fails closed
 * (null) on anything that one would reject: a page for a different share, rows
 * that disagree on decimals, a row that does not parse. Null makes the compute
 * answer `no-rate-series`, which shows "—".
 */
export function toYieldRateSeries(
  response: PpUsdcRateHistoryResponse | null,
  share: string,
): YieldRateSeries | null {
  if (response === null) return null;
  const shareKey = share.toLowerCase();
  if ((response.ppUsdcAddress ?? '').toLowerCase() !== shareKey) return null;
  let shareDecimals: number | null = null;
  let assetDecimals: number | null = null;
  const observations: YieldRateObservation[] = [];
  for (const row of response.snapshots) {
    if (row.shareDecimals !== null && row.shareDecimals !== undefined) {
      if (shareDecimals !== null && shareDecimals !== row.shareDecimals) return null;
      shareDecimals = row.shareDecimals;
    }
    if (row.assetDecimals !== null && row.assetDecimals !== undefined) {
      if (assetDecimals !== null && assetDecimals !== row.assetDecimals) return null;
      assetDecimals = row.assetDecimals;
    }
    const timestamp = isoToSeconds(row.observationTimestamp);
    const exchangeRate = toBigInt(row.exchangeRate);
    const block = toBigInt(row.observationBlock);
    if (timestamp === null || exchangeRate === null || block === null) return null;
    observations.push({ timestamp, exchangeRate, block });
  }
  if (observations.length > 0 && (shareDecimals === null || assetDecimals === null)) return null;
  observations.sort((a, b) => a.timestamp - b.timestamp);
  return {
    share: shareKey as Address,
    shareDecimals: shareDecimals ?? 0,
    assetDecimals: assetDecimals ?? 0,
    observations,
  };
}

/**
 * The chain's deposits feed narrowed to one share, as the SDK's
 * `YieldDepositFact[]`. Rows without value columns are skipped, as the SDK
 * skips them (the compute then reports `deposit-fact-missing` if one of them
 * was ours). A row that does not parse makes the whole feed null: a fact we
 * cannot read is not a fact we may leave out silently.
 */
export function toYieldDepositFacts(
  response: YieldDepositsResponse | null,
  share: string,
): SdkYieldDepositFact[] | null {
  if (response === null) return null;
  const shareKey = share.toLowerCase();
  const facts: SdkYieldDepositFact[] = [];
  for (const row of response.deposits) {
    // Typed as required, but the payload is not validated: a row that does not
    // name its share cannot be attributed, so the whole feed fails closed.
    if (!row.asset) return null;
    if (row.asset.toLowerCase() !== shareKey) continue;
    if (row.grossUnderlying === null || row.noteShares === null || row.totalSharesMinted === null) continue;
    const grossUnderlying = toBigInt(row.grossUnderlying);
    const noteShares = toBigInt(row.noteShares);
    const totalSharesMinted = toBigInt(row.totalSharesMinted);
    const vettingFeeShares = row.vettingFeeShares == null ? null : toBigInt(row.vettingFeeShares);
    const outputCommitment = toPaddedHex(row.outputCommitment);
    const blockTimestamp = isoToSeconds(row.blockTimestamp);
    if (
      grossUnderlying === null || noteShares === null || totalSharesMinted === null
      || (row.vettingFeeShares != null && vettingFeeShares === null)
      || outputCommitment === null || blockTimestamp === null
    ) {
      return null;
    }
    facts.push({
      outputCommitment,
      asset: shareKey as Address,
      txHash: row.txHash as Hash,
      grossUnderlying,
      noteShares,
      totalSharesMinted,
      vettingFeeShares: vettingFeeShares ?? totalSharesMinted - noteShares,
      blockTimestamp,
    });
  }
  return facts;
}

/** The chain-tagged snapshot PoolsProvider holds (every EVM chain merged). */
export type ChainTaggedSnapshot = {
  deposits: readonly (SnapshotDeposit & { chainId: number })[];
  transacts: readonly (SnapshotTransact & { chainId: number })[];
  ragequits: readonly (SnapshotRagequit & { chainId: number })[];
  /**
   * Per chain, the sections that lost rows, in the SDK's `drops` shape. Absent
   * for a chain whose sections all arrived. The SDK's reducer reads it: lost
   * transacts or ragequits mark the events incomplete, so an exited position is
   * never valued as still held.
   */
  dropsByChain?: Readonly<Record<number, EventSnapshotDrops>>;
};

/** The SDK's `yieldEarnedEventsFromSnapshot`, injected so this module stays off the SDK runtime. */
export type SnapshotEventsReducer = (snapshot: {
  deposits: never[];
  transacts: never[];
  ragequits: never[];
  drops?: EventSnapshotDrops;
}) => YieldEarnedEvents;

/**
 * One chain's rows of the merged snapshot, through the SDK's own reducer.
 * The rows are the ASP's raw ones (decimal strings): the reducer only reads
 * commitments, nullifiers, tx hashes, ISO timestamps and `withdrawnValue`, and
 * the compute normalises every key with BigInt, which takes either spelling.
 * The chain's `drops`, when any, go along with them.
 */
export function yieldEarnedEventsForChain(
  snapshot: ChainTaggedSnapshot,
  chainId: number,
  reduce: SnapshotEventsReducer,
): YieldEarnedEvents {
  const mine = <T extends { chainId: number }>(rows: readonly T[]) => rows.filter((r) => r.chainId === chainId);
  const drops = snapshot.dropsByChain?.[chainId];
  return reduce({
    deposits: mine(snapshot.deposits) as never[],
    transacts: mine(snapshot.transacts) as never[],
    ragequits: mine(snapshot.ragequits) as never[],
    ...(drops ? { drops } : {}),
  });
}

/**
 * The drops record for one chain's raw payload. ppv2 does not run the SDK's
 * tolerant parser on this payload (rows are passed through as served), so the
 * only loss it can see is a whole section missing. That is recorded as a drop
 * of unknown size and height: fail closed, never "no spends".
 */
export function missingSectionDrops(payload: {
  deposits?: unknown;
  transacts?: unknown;
  ragequits?: unknown;
}): EventSnapshotDrops | undefined {
  const drops: EventSnapshotDrops = {};
  for (const section of ['deposits', 'transacts', 'ragequits'] as const) {
    if (!Array.isArray(payload[section])) drops[section] = { dropped: 1, earliestDroppedBlock: null };
  }
  return Object.keys(drops).length > 0 ? drops : undefined;
}

/** The SDK's answer reduced to what the portfolio keeps. */
export function toYieldEarnedEntry(result: YieldEarned, assetDecimals: number): YieldEarnedEntry {
  // Right after a withdrawal the note is SPENT locally while the event snapshot,
  // read on the feed grid, does not hold the spend yet. The SDK answers
  // exit-timestamp-missing until the next snapshot carries it: that is a wait,
  // not "Unavailable" (QA 2026-12-02, USDC row after a 20 USDC withdrawal).
  if (result.status !== 'ok' && result.reason === 'exit-timestamp-missing') return { status: 'loading', reason: result.reason };
  if (result.status !== 'ok') return { status: 'unavailable', reason: result.reason };
  return {
    status: 'ok',
    earnedTotal: result.earnedTotal,
    maxUnderstatement: result.maxUnderstatement,
    assetDecimals,
    heldShares: result.heldShares,
  };
}

// ── Display ────────────────────────────────────────────────────────────────

/**
 * Does `maxUnderstatement` round to zero at the precision `symbol` is shown
 * with? The SDK sets no threshold and says to show the figure only when it
 * does. Half a display unit, compared in integers:
 * `bound * 2 * 10^digits < 10^assetDecimals`.
 */
export function understatementRoundsToZero(
  maxUnderstatement: bigint,
  assetDecimals: number,
  symbol: string,
): boolean {
  if (maxUnderstatement < 0n) return false;
  const digits = displayFractionDigits(symbol);
  return maxUnderstatement * 2n * 10n ** BigInt(digits) < 10n ** BigInt(assetDecimals);
}

export type YieldEarnedDisplay = {
  /** e.g. "+1.23 USDC", "<0.01 USDC", "0 USDC", or "+1.23+ USDC" for a lower bound. */
  text: string;
  /** The figure in underlying units, for a USD total. A lower bound when `lowerBound`. */
  amount: number;
  /** The SDK's understatement bound shows at display precision: `amount` is the floor of the range. */
  lowerBound?: boolean;
};

/**
 * The row's earned text in the underlying (`symbol` is the display symbol:
 * USDC, USDT, ETH), or null for "—" when the SDK gave no figure.
 *
 * The SDK's figure can understate by up to `maxUnderstatement`. When that
 * rounds to zero at display precision the figure prints as is. When it does
 * not, the figure is printed as a lower bound: rounded DOWN to display
 * precision, with no extra marker since the floor never overstates. It used
 * to print "—" instead, and that hid every large position: a flow valued off
 * the hourly rate history carries one hour of rate drift as its bound, about
 * 4e-6 of the flow, which on 1762 USDC is 0.007 USDC, over the half cent
 * USDC is shown to (QA of #67, the Ethereum USDC row on "—" while the small
 * USDT rows had figures). A negative figure is only possible within the
 * bound (the SDK answers `inconsistent` beyond it), so it prints as zero.
 */
export function yieldEarnedDisplay(entry: YieldEarnedEntry | undefined, symbol: string): YieldEarnedDisplay | null {
  if (!entry || entry.status !== 'ok') return null;
  const value = entry.earnedTotal > 0n ? entry.earnedTotal : 0n;
  if (!understatementRoundsToZero(entry.maxUnderstatement, entry.assetDecimals, symbol)) {
    // Floored, never rounded up: a lower bound must not overstate.
    const hidden = entry.assetDecimals - displayFractionDigits(symbol);
    const step = hidden > 0 ? 10n ** BigInt(hidden) : 1n;
    const floored = value - (value % step);
    const amount = Number(formatUnits(floored, entry.assetDecimals));
    const formatted = formatTokenBalance(amount, symbol);
    // No trailing "+": the floor already never overstates, and "+15.95+ USDC" read as a typo.
    return { text: `${floored > 0n ? '+' : ''}${formatted} ${symbol}`, amount, lowerBound: true };
  }
  const amount = Number(formatUnits(value, entry.assetDecimals));
  const digits = displayFractionDigits(symbol);
  const step = 10n ** BigInt(Math.max(0, entry.assetDecimals - digits));
  if (value > 0n && value + entry.maxUnderstatement < step) {
    return { text: `<${formatUnits(step, entry.assetDecimals)} ${symbol}`, amount };
  }
  const formatted = formatTokenBalance(amount, symbol);
  if (value === 0n) return { text: `${formatted} ${symbol}`, amount: 0 };
  if (formatted.startsWith('<')) return { text: `${formatted} ${symbol}`, amount };
  return { text: `+${formatted} ${symbol}`, amount };
}

/**
 * A stored note as the account export persists it (the SDK's `Note`), only the
 * fields the earned compute reads.
 */
export type StoredYieldNote = {
  commitment: string;
  value: string | number | bigint;
  tokenId: unknown;
  status: YieldEarnedNote['status'];
  createdAtBlock?: unknown;
  isOwned?: boolean;
  depositSecret?: unknown;
};

/**
 * The wallet's notes of one share as the SDK's `YieldEarnedNote[]`: the same
 * reduction `PoolSessionYieldEarned` does over its live note manager, run over
 * a chain's STORED account export. That is how a share on a chain other than
 * the session's gets its figure: the live manager only holds the session
 * chain's notes. Pure: the nullifier hash and the timestamp parse are injected.
 */
export function yieldEarnedNotesForShare(
  notes: readonly StoredYieldNote[],
  share: string,
  nullifierOf: (commitment: Hex) => Hex,
  timestampOf: (createdAtBlock: Hex) => number | null,
): YieldEarnedNote[] {
  const shareKey = share.toLowerCase();
  return notes
    .filter((note) => note.isOwned === true && String(note.tokenId).toLowerCase() === shareKey)
    .map((note) => ({
      commitment: note.commitment as Hex,
      nullifier: nullifierOf(note.commitment as Hex),
      shares: BigInt(note.value),
      status: note.status,
      createdAt: timestampOf(String(note.createdAtBlock ?? '') as Hex),
      originatedHere: note.depositSecret !== undefined,
    }));
}

/**
 * One yield row's earned state. Three different things, never folded together:
 *   - `loading`: no figure YET. A shimmer, never "0";
 *   - `unavailable`: no figure from these inputs. "—", no animation;
 *   - `ok`: a computed figure, which may honestly be 0 (a deposit minutes old).
 */
export type YieldEarnedRow =
  | { state: 'loading' }
  | { state: 'unavailable' }
  | { state: 'ok'; display: YieldEarnedDisplay };

/**
 * The row's state from its entry. `rowHoldsShares` is whether the portfolio
 * row itself holds shares (active or pending).
 *
 * Loading covers three cases: no entry yet (the first compute has not
 * finished), an input the hook is still waiting on, and a compute that came
 * back "ok, 0 shares held" for a row that holds shares. That last one is how
 * "0 USDC" and "$0.00" reached the page while loading (Nathaniel, QA #67): the
 * SDK computes over the notes it has, and before the account's notes reach the
 * note manager (or the chain's stored export) that is none, so it answers a
 * confident 0. A position the wallet holds cannot have been computed over no
 * notes, so that 0 is "not yet".
 */
export function yieldEarnedRow(
  entry: YieldEarnedEntry | undefined,
  symbol: string,
  rowHoldsShares: boolean,
): YieldEarnedRow {
  if (!entry || entry.status === 'loading') return { state: 'loading' };
  if (entry.status === 'unavailable') return { state: 'unavailable' };
  if (rowHoldsShares && entry.heldShares === 0n) return { state: 'loading' };
  const display = yieldEarnedDisplay(entry, symbol);
  return display ? { state: 'ok', display } : { state: 'unavailable' };
}

/**
 * The page's total, in USD.
 *   - `loading`: no row has a figure yet and at least one is still computing;
 *   - `unavailable`: no row has a figure and none is coming ("—");
 *   - `ok`: the priced figures summed. `partial` when a row has no figure, no
 *     price, or only a lower bound (the tile adds "+"). `loading` when a row
 *     is still computing, so the tile keeps a "syncing" badge beside the sum.
 */
export type YieldEarnedTotal =
  | { state: 'loading' }
  | { state: 'unavailable' }
  | { state: 'ok'; usd: number; partial: boolean; loading: boolean };

/**
 * A row without a figure is left out and the total is flagged `partial`, so
 * the tile shows what is known as a lower bound instead of waiting on a row
 * that may never resolve, without passing a sum of some rows off as the whole.
 * A row still loading is never counted as 0: with nothing else known the tile
 * is `loading`, not "$0.00".
 */
export function totalYieldEarnedUsd(
  rows: readonly { earned: YieldEarnedRow; underlyingPriceUsd: number }[],
): YieldEarnedTotal {
  let total = 0;
  let counted = 0;
  let partial = false;
  let loading = false;
  for (const row of rows) {
    if (row.earned.state === 'loading') { loading = true; partial = true; continue; }
    if (row.earned.state === 'unavailable') { partial = true; continue; }
    const earned = row.earned.display;
    if (earned.lowerBound) partial = true;
    if (earned.amount === 0) { counted += 1; continue; }
    if (!(row.underlyingPriceUsd > 0)) { partial = true; continue; }
    total += earned.amount * row.underlyingPriceUsd;
    counted += 1;
  }
  // A known zero plus unfinished rows is still an unknown total.
  if (loading && total === 0) return { state: 'loading' };
  if (counted === 0) return loading ? { state: 'loading' } : { state: 'unavailable' };
  return { state: 'ok', usd: total, partial, loading };
}

/**
 * A header figure. `text` null with `loading`: nothing known yet, the page
 * draws a shimmer block in its place, never "0". `text` with `loading`: the
 * known part, not final yet (a "syncing" badge beside it).
 */
export type FigureDisplay = { text: string | null; loading: boolean };

/** Nothing known yet: a shimmer block, never a figure. */
export const FIGURE_LOADING: FigureDisplay = { text: null, loading: true };

/** The "Yield earned" tile. Null renders "—". */
export function yieldEarnedTileDisplay(
  total: YieldEarnedTotal,
  formatUsd: (usd: number) => string,
): FigureDisplay | null {
  if (total.state === 'loading') return FIGURE_LOADING;
  if (total.state === 'unavailable') return null;
  return { text: `${formatUsd(total.usd)}${total.partial ? '+' : ''}`, loading: total.loading };
}

/**
 * The "Pending" figure. It sums the account's pending notes, so while the
 * account is still syncing a 0 there only means "none found yet", and a yield
 * row's pending shares have no value until the share rate arrives. Neither is
 * a figure: a shimmer block. A figure above 0 found mid-sync shows, with the
 * "syncing" badge, since more may land. A rate that failed (not loading)
 * stays "Value unavailable".
 */
export function pendingValueDisplay(params: {
  /** Pools or prices not loaded: nothing on the page is known yet. */
  pageLoading: boolean;
  /** The account's notes are still syncing. */
  accountSyncing: boolean;
  /** Share rates still loading. */
  ratesLoading: boolean;
  value: number;
  /** Some pending shares could not be valued (no rate or no price). */
  valueUnavailable: boolean;
  formatUsd: (usd: number) => string;
}): FigureDisplay {
  const { pageLoading, accountSyncing, ratesLoading, value, valueUnavailable, formatUsd } = params;
  if (pageLoading) return FIGURE_LOADING;
  if (valueUnavailable) {
    return ratesLoading ? FIGURE_LOADING : { text: 'Value unavailable', loading: false };
  }
  if (accountSyncing && value === 0) return FIGURE_LOADING;
  return { text: formatUsd(value), loading: false };
}

/**
 * The header's yield total. While rows are still computing, their sum is only a
 * part, so a saved total stays until the sum is complete. The rows keep their
 * saved figures the same way (components/portfolio/portfolio-page-content.tsx).
 */
export function yieldEarnedTotalText(tile: FigureDisplay | null, saved: string | null | undefined): string | null {
  return (tile?.loading ? saved ?? tile.text : tile?.text ?? saved) ?? null;
}
