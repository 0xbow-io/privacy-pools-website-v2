import { describe, expect, test } from 'bun:test';
import type { Transaction } from '@/components/pools-provider';
import { assetFilterOptions, matchesAssetFilter, multiFilterGroup, phoneFilterColumns, type FilterColumn } from '../ledger-filters';

const row = (asset: string, type = 'Deposit') => ({ type, asset, chainId: 1, tokenAddress: '0x1' }) as unknown as Transaction;
const swap = (from: string, to: string) => ({ ...row(from, 'Swap'), swapOut: { asset: to, chainId: 1, tokenAddress: '0x2' } }) as unknown as Transaction;

describe('asset filter', () => {
  test('lists the names the rows print, most used first', () => {
    expect(assetFilterOptions([row('USDT'), row('ETH'), row('WETH'), row('USDC')])).toEqual(['ETH', 'USDC', 'USDT']);
  });

  test('lists and matches a swap under both of its assets', () => {
    const tx = swap('USDC', 'USDT');
    expect(assetFilterOptions([tx])).toEqual(['USDC', 'USDT']);
    expect(matchesAssetFilter(tx, new Set(['USDC']))).toBe(true);
    expect(matchesAssetFilter(tx, new Set(['USDT']))).toBe(true);
    expect(matchesAssetFilter(tx, new Set(['ETH']))).toBe(false);
  });

  test('keeps every row when nothing is chosen', () => {
    expect(matchesAssetFilter(row('USDC'), new Set())).toBe(true);
  });
});

test('a multiple choice adds, removes and clears', () => {
  let chosen: ReadonlySet<string> = new Set();
  const group = () => multiFilterGroup('Asset', ['ETH', 'USDC'], chosen, (next) => { chosen = next; });
  expect(group().selected).toEqual(['All']);
  group().onChange('USDC');
  group().onChange('ETH');
  expect(group().selected).toEqual(['ETH', 'USDC']);
  group().onChange('ETH');
  expect(group().selected).toEqual(['USDC']);
  group().onChange('All');
  expect(chosen.size).toBe(0);
});

test('phones get one button per filter, and none for a filter the list does not offer', () => {
  const group = (label: string, value = 'All') => ({ label, value, options: ['All'], onChange: () => {} });
  const columns: FilterColumn[] = [
    { label: 'Transaction', active: true, groups: [group('Type', 'Deposit')] },
    { label: 'Amount', active: false, groups: [group('Asset'), group('Value in USD')] },
    { label: 'Details', active: false, groups: [group('Network')] },
  ];
  expect(phoneFilterColumns(columns).map(({ label, active }) => [label, active]))
    .toEqual([['Type', true], ['Asset', false], ['Network', false], ['Amount', false]]);
});
