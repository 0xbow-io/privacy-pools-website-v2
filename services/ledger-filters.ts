import type { Transaction } from '@/components/pools-provider';
import { displayTokenSymbol } from '@/services/share-display';
import { anyLeg } from '@/services/swap-rows';

export type FilterGroup = { label: string; value: string; options: readonly string[]; selected?: readonly string[]; onChange: (value: string) => void };
export type FilterColumn = { label: string; hint?: string; active: boolean; groups: FilterGroup[] };

/** The assets of these rows, most used first, under the name a row prints. A swap counts for both of its assets. */
export function assetFilterOptions(rows: readonly Transaction[]): string[] {
  const uses = new Map<string, number>();
  for (const tx of rows) anyLeg(tx, (leg) => {
    const asset = displayTokenSymbol(leg.asset);
    if (asset) uses.set(asset, (uses.get(asset) ?? 0) + 1);
    return false;
  });
  return [...uses].sort(([a, m], [b, n]) => n - m || a.localeCompare(b)).map(([asset]) => asset);
}

/** Empty choice = every asset. */
export function matchesAssetFilter(tx: Transaction, chosen: ReadonlySet<string>): boolean {
  return chosen.size === 0 || anyLeg(tx, (leg) => chosen.has(displayTokenSymbol(leg.asset)));
}

/** A group where several options can be on. "All" clears it. */
export function multiFilterGroup(label: string, options: readonly string[], chosen: ReadonlySet<string>, onChange: (next: ReadonlySet<string>) => void): FilterGroup {
  const selected = options.filter((option) => chosen.has(option));
  return {
    label, value: selected[0] ?? 'All', options: ['All', ...options], selected: selected.length ? selected : ['All'],
    onChange: (option) => {
      if (option === 'All') { onChange(new Set()); return; }
      const next = new Set(chosen);
      if (!next.delete(option)) next.add(option);
      onChange(next);
    },
  };
}

export const AMOUNT_SORTS = ['Newest first', 'Highest first', 'Lowest first'] as const;
export type AmountSort = (typeof AMOUNT_SORTS)[number];

/** The feed is newest first already. A row that shows no value goes last either way. */
export function sortByAmount<T>(rows: readonly T[], sort: AmountSort, usdOf: (row: T) => number | null): T[] {
  if (sort === 'Newest first') return [...rows];
  const direction = sort === 'Highest first' ? -1 : 1;
  return rows.map((row) => ({ row, usd: usdOf(row) }))
    .sort((a, b) => a.usd === null || b.usd === null ? Number(a.usd === null) - Number(b.usd === null) : direction * (a.usd - b.usd))
    .map(({ row }) => row);
}

/** Phone rows have no columns to sit under, so each filter is its own button, the most useful first. */
export function phoneFilterColumns(columns: readonly FilterColumn[]): FilterColumn[] {
  const groups = columns.flatMap((column) => column.groups);
  return ([['Type', ['Type']], ['Asset', ['Asset']], ['Network', ['Network']], ['Amount', ['Sort', 'Value in USD']], ['Time', ['Period']], ['Status', ['Status']]] as const)
    .flatMap(([label, names]) => {
      const own = groups.filter((group) => (names as readonly string[]).includes(group.label));
      // The first option of a group is its default.
      return own.length ? [{ label, active: own.some((group) => group.value !== group.options[0]), groups: own }] : [];
    });
}
