/** Card padding uses outer width. Transaction tracks and breakpoints use inner width. */
export const MY_POOLS_TABLE_WIDTH = 800;
export const MY_POOLS_BALANCE_METRICS_WIDTH = 640;
// Below this width the amount column cannot fit both marked swap legs and their arrow.
export const MY_POOLS_SUMMARY_WIDTH = 688;

/** Shared column geometry: the headings and cells must use the same widths. */
export const MY_POOLS_COLUMNS = { time: 56, status: 36, transaction: 160, details: 116, actions: 32, gap: 8 } as const;

/** Wide cards have space to name status and network. Headers and rows use the same tracks. */
export function myPoolsLedgerColumns(width: number) {
  if (width < 1040) return { ...MY_POOLS_COLUMNS, network: 0 };
  const extra = Math.min(240, width - 1040);
  const status = 148 + Math.round(extra * 0.06);
  return {
    ...MY_POOLS_COLUMNS,
    time: 76 + Math.round(extra * 0.07),
    status,
    transaction: status + MY_POOLS_COLUMNS.gap + 148 + Math.round(extra * 0.10),
    network: 108 + Math.round(extra * 0.20),
    details: 136 + Math.round(extra * 0.22),
  };
}

/** Keep an anchored menu clear of viewport edges and fixed navigation. */
export function myPoolsMenuPlacement({ x, y, anchorWidth, anchorHeight, viewportWidth, viewportHeight, menuWidth, bottomInset }: {
  x: number; y: number; anchorWidth: number; anchorHeight: number;
  viewportWidth: number; viewportHeight: number; menuWidth: number; bottomInset: number;
}, alignEnd: boolean) {
  const margin = 16;
  const width = Math.min(menuWidth, viewportWidth - margin * 2);
  const preferredX = alignEnd ? x + anchorWidth - width : x;
  const left = Math.max(margin, Math.min(preferredX, viewportWidth - width - margin)) - x;
  const below = Math.max(0, viewportHeight - bottomInset - y - anchorHeight - 8);
  const above = Math.max(0, y - 80 - 8);
  const upwards = below < 320 && above > below;
  return { width, left, upwards, maxHeight: Math.min(420, upwards ? above : below) };
}

/** Give wide summaries room for a pair of token amounts without crowding actions. */
export const myPoolsSummaryAmountWidth = (width: number) => {
  // Reserve 152px for transaction identity and 66px for the menu and gaps.
  if (width >= 440) return Math.min(320, width - 218);
  const track = Math.min(160, Math.floor(width * (width < 320 ? 0.47 : 0.46)));
  // Take the menu clearance from the amount track to preserve the transaction text guide.
  return width < 320 ? Math.max(126, track - 12) : track - 18;
};

/** Give a swap its own line when two marked amounts and a spaced arrow cannot share the summary column. */
export const myPoolsSwapNeedsOwnLine = (width: number) => width < MY_POOLS_SUMMARY_WIDTH && myPoolsSummaryAmountWidth(width) < 300;
