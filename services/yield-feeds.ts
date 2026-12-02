// Pure helpers for the public ppUSDC yield feeds (asp-v2 PR #90 / issue #89).
// No React / react-query / api-client imports — unit-tested in
// services/__tests__/yield-feeds.test.ts. hooks/use-yield-feeds.ts is the
// react-query layer on top.
//
// ── NET vs GROSS (read before touching any APY here) ──────────────────────
// The feeds expose TWO different APYs and they are NOT interchangeable:
//   • NET ppUSDC realized APY — annualized (compounded) growth of the vault's
//     assets-per-share (PPYieldToken.exchangeRate) over a trailing window:
//     what a ppUSDC holder actually earned, AFTER the protocol yield fee.
//   • GROSS Aave supply APY — the same yield BEFORE the fee, derived as
//     gross = net / (1 − feeBps).
// Every display must say which one it is. The gross derivation below mirrors
// apps/api-gateway/src/utils/yield-apy.util.ts on
// asp-v2@feat/yield-portfolio-data verbatim (same formula, same bps rounding,
// same null-on-degenerate-input rules).
// ─────────────────────────────────────────────────────────────────────────

import type { PpUsdcVaultMetricsResponse } from '@/services/api-types';

/**
 * HTTP status the feeds answer with while the chain has no yield pool
 * configured. The three endpoints are config-gated dormant server-side, so a
 * 404 is the NORMAL "not deployed yet" answer — never an error to surface.
 */
export const YIELD_FEED_UNAVAILABLE_STATUS = 404;

/**
 * True when `error` is the feeds' "not configured on this chain" answer.
 * Duck-typed on APIError.statusCode (services/api-client.ts:25-34) so this
 * module stays import-free and testable without the client/env.
 */
export function isYieldFeedUnavailableError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  return (error as { statusCode?: unknown }).statusCode === YIELD_FEED_UNAVAILABLE_STATUS;
}

export type YieldFeedResult<T> = { status: 'ok'; value: T } | { status: 'unavailable' };

/**
 * Runs a feed request and folds the dormant-feed 404 into a clean
 * `{ status: 'unavailable' }` value. REAL failures (network, 5xx, malformed
 * body) still throw, so react-query can retry/report them normally.
 */
export async function loadYieldFeed<T>(load: () => Promise<T>): Promise<YieldFeedResult<T>> {
  try {
    return { status: 'ok', value: await load() };
  } catch (error) {
    if (isYieldFeedUnavailableError(error)) return { status: 'unavailable' };
    throw error;
  }
}

// ── Feed pagination (asp-v2@5f6b522, PR #90 review fixes) ────────────────
//
// The deposit-facts and rate-history feeds are PAGED: the server returns at
// most YIELD_FEED_PAGE_SIZE rows per response and `lastSyncedId` is the id of
// the LAST ROW RETURNED (no longer the feed head). A single fetch of a feed
// longer than one page would therefore silently hold only the OLDEST page —
// the chart's "latest" observations would be stale history. Every bootstrap
// must drain pages until the feed says caught-up.

/**
 * The server's default page size (PublicService.YIELD_FEED_PAGE_SIZE). An ASP
 * that answers `hasMore` says when the feed ends. One that does not (it
 * predates the `limit` parameter, which it ignores) serves pages of exactly
 * this many rows, and the drain below falls back to that rule.
 */
export const YIELD_FEED_PAGE_SIZE = 1000;

/**
 * Drain guard: at most this many pages per drain (25k rows at the old
 * 1000-row pages), so a runaway feed — or a buggy cursor — can never turn one query
 * into an unbounded request storm.
 */
export const YIELD_FEED_MAX_PAGES = 25;

/** Why a drain stopped. Only 'complete' may be published as a healthy feed. */
export type YieldFeedDrainReason = 'complete' | 'max-pages' | 'stalled';

export type DrainedYieldFeed<TPage, TRow> = {
  /** Why the drain stopped — anything but 'complete' is a partial feed. */
  reason: YieldFeedDrainReason;
  /** The last page fetched — carries the non-row envelope fields verbatim. */
  page: TPage;
  /** Every row across all pages, in server order (id ascending). */
  rows: TRow[];
  /** Cursor after the drain — the resume point a future poll passes as `sinceId`. */
  lastSyncedId: string;
  /** True when YIELD_FEED_MAX_PAGES stopped the drain before an empty page. */
  truncated: boolean;
};

/**
 * Fetches feed pages until caught-up: the page's `hasMore` when the ASP sends
 * it, otherwise an empty or short page (see the loop), guarded by a
 * non-advancing-cursor check and the YIELD_FEED_MAX_PAGES cap. Also compatible with the pre-pagination protocol
 * (one all-rows page whose lastSyncedId is the head): the follow-up request
 * comes back empty and the drain stops. Errors (including the dormant-feed
 * 404) propagate to the caller — run the drain inside loadYieldFeed().
 */
export async function drainYieldFeedPages<TPage, TRow>(params: {
  fetchPage: (sinceId: string | undefined) => Promise<TPage>;
  rowsOf: (page: TPage) => readonly TRow[];
  cursorOf: (page: TPage) => string;
  /** The page's `hasMore`, or undefined from an ASP that predates it. */
  hasMoreOf?: (page: TPage) => boolean | undefined;
  /** Resume point from a previous drain; omit to bootstrap from the start. */
  sinceId?: string;
  maxPages?: number;
}): Promise<DrainedYieldFeed<TPage, TRow>> {
  const maxPages = Math.max(1, Math.floor(params.maxPages ?? YIELD_FEED_MAX_PAGES));
  let cursor = params.sinceId;
  const rows: TRow[] = [];
  let page = await params.fetchPage(cursor);
  let pageRows = params.rowsOf(page);
  rows.push(...pageRows);
  let pages = 1;
  let reason: YieldFeedDrainReason = 'complete';
  while (pageRows.length > 0) {
    // An ASP that answers `hasMore` settles it, whatever the page size.
    const hasMore = params.hasMoreOf?.(page);
    if (hasMore === false) break;
    // Otherwise the post-5f6b522 protocol: pages are capped at
    // YIELD_FEED_PAGE_SIZE rows and a SHORT page means caught up — stopping here (rather than probing for an
    // empty page) both saves a request per drain and, more importantly, means
    // a transient failure on that pointless probe can no longer throw away a
    // fully drained feed. A page LARGER than the cap can only be the old
    // unpaginated protocol, which returns everything at once — also complete.
    // Exactly PAGE_SIZE rows is the one ambiguous case and needs another page.
    // (If the server ever REDUCES its page size, a full mid-feed page would
    // read as short and end the drain early — that is a protocol change and
    // gets caught by the backend mirror tests, not silently papered over.)
    if (hasMore === undefined && pageRows.length !== YIELD_FEED_PAGE_SIZE) break;
    const next = params.cursorOf(page);
    // A non-advancing or REGRESSING cursor can only be a server bug; keeping
    // going would refetch the same rows forever (or ping-pong between two
    // cursors, which plain equality would miss). Numeric compare when both
    // sides are numeric — these ids are decimal strings.
    if (!next || !advances(next, cursor)) {
      reason = 'stalled';
      break;
    }
    if (pages >= maxPages) {
      reason = 'max-pages';
      break;
    }
    cursor = next;
    page = await params.fetchPage(cursor);
    pageRows = params.rowsOf(page);
    rows.push(...pageRows);
    pages += 1;
  }
  return {
    page,
    rows,
    lastSyncedId: params.cursorOf(page),
    reason,
    truncated: reason !== 'complete',
  };
}

/** Did the cursor move strictly FORWARD? Numeric when possible, else inequality. */
function advances(next: string, cursor: string | undefined): boolean {
  if (cursor === undefined) return true;
  if (/^\d+$/.test(next) && /^\d+$/.test(cursor)) {
    try {
      return BigInt(next) > BigInt(cursor);
    } catch {
      return next !== cursor;
    }
  }
  return next !== cursor;
}

/**
 * GROSS Aave supply APY from the net realized APY and the on-chain protocol
 * fee: gross = net / (1 − feeBps/10000). null when either input is missing or
 * the fee is degenerate (<0 or ≥100%). Parity with the ASP util.
 */
export function grossAaveApyBps(netBps: number | null, feeBps: number | null): number | null {
  if (netBps == null || feeBps == null) return null;
  const feeFraction = feeBps / 10_000;
  if (feeFraction >= 1 || feeFraction < 0) return null;
  return Math.round(netBps / (1 - feeFraction));
}

/** Basis points → display percent (324 bps → 3.24). null passes through. */
export function bpsToPercent(bps: number | null | undefined): number | null {
  if (bps == null || !Number.isFinite(bps)) return null;
  return bps / 100;
}

/** The vault feed's NET ppUSDC realized APY as a percent (null = unavailable). */
export function netRealizedApyPercent(
  metrics: PpUsdcVaultMetricsResponse | undefined,
): number | null {
  return bpsToPercent(metrics?.netRealizedApy?.apyBps ?? null);
}

/**
 * The vault feed's DERIVED GROSS Aave supply APY as a percent. Deliberately a
 * separate function from netRealizedApyPercent — never swap one for the other.
 */
export function grossAaveApyPercent(
  metrics: PpUsdcVaultMetricsResponse | undefined,
): number | null {
  return bpsToPercent(metrics?.grossAaveApy?.apyBps ?? null);
}

// ── Headline APY resolution ──────────────────────────────────────────────

/**
 * Where a displayed APY came from:
 *   'ppusdc-net-realized' — the feed's NET ppUSDC realized APY (real).
 *   'env-placeholder'     — the static EXPO_PUBLIC_YIELD_APY value.
 * A null source means UNAVAILABLE: the number is omitted (config/yield.ts
 * policy). There is no gross-APY headline: the surfaces show what a holder
 * earns, and mixing the two would misreport yield.
 */
export type YieldApySource = 'ppusdc-net-realized' | 'env-placeholder';

export type ResolvedYieldApy = {
  /** Percent to display, or null = unavailable → render the label with no number. */
  percent: number | null;
  source: YieldApySource | null;
  /** Trailing window of the realized figure (feed source only). */
  windowDays: number | null;
};

export const UNAVAILABLE_YIELD_APY: ResolvedYieldApy = {
  percent: null,
  source: null,
  windowDays: null,
};

/**
 * Headline APY precedence: the feed's NET realized APY when available, else the
 * static env placeholder, else unavailable (omit the number). The caller keeps
 * `source` so the UI can label a real figure as the net realized APY instead of
 * passing it off as Aave's gross supply APY.
 */
export function resolveYieldApy(params: {
  feedNetApyBps: number | null | undefined;
  feedWindowDays?: number | null;
  envApyPercent: number | null;
}): ResolvedYieldApy {
  const feedPercent = bpsToPercent(params.feedNetApyBps ?? null);
  if (feedPercent !== null) {
    return {
      percent: feedPercent,
      source: 'ppusdc-net-realized',
      windowDays: params.feedWindowDays ?? null,
    };
  }
  if (params.envApyPercent !== null && Number.isFinite(params.envApyPercent)) {
    return { percent: params.envApyPercent, source: 'env-placeholder', windowDays: null };
  }
  return UNAVAILABLE_YIELD_APY;
}
