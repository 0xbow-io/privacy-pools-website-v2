// The v1 pools' public events, decoded and ordered. Pure, so it is testable.
import { decodeEventLog, parseAbi, toEventSelector, type Hex } from 'viem';
import { v1PoolOf, v1PoolsOn } from '@/config/v1-move';
import type { V1PoolHistory } from '@/services/v1-move/types';

const EVENTS = parseAbi([
  'event Deposited(address indexed _depositor, uint256 _commitment, uint256 _label, uint256 _value, uint256 _precommitmentHash)',
  'event Withdrawn(address indexed _processooor, uint256 _value, uint256 _spentNullifier, uint256 _newCommitment)',
  'event Ragequit(address indexed _ragequitter, uint256 _commitment, uint256 _label, uint256 _value)',
]);

/** topics[0] of the only filter ever sent. No indexed value is ever filtered on. */
export const V1_EVENT_TOPICS: Hex[] = EVENTS.map((event) => toEventSelector(event));

export type RawLog = {
  address: string; topics: Hex[]; data: Hex;
  blockNumber: Hex; logIndex: Hex; transactionHash: Hex; removed?: boolean;
};

/** The pools of one chain. An address alone does not name a pool: v1 has the same one on three chains. */
export function emptyHistory(chainId: number): V1PoolHistory[] {
  return v1PoolsOn(chainId).map(({ symbol }) => ({ chainId, symbol, deposits: [], withdrawals: [], ragequits: [], leaves: [] }));
}

/** The withdrawal that published `commitment`, if it is in this copy. */
export function withdrawalOf(pools: readonly V1PoolHistory[], commitment: bigint) {
  return pools.flatMap((pool) => pool.withdrawals).find((w) => w.newCommitment === commitment) ?? null;
}

/** Whether a note was spent, whatever amount left it. */
export function isSpent(pools: readonly V1PoolHistory[], nullifier: bigint): boolean {
  return pools.some((pool) => pool.withdrawals.some((w) => w.spentNullifier === nullifier));
}

/** `history` plus `logs` of the same chain, which must all be newer than what it already holds. */
export function appendLogs(history: V1PoolHistory[], logs: readonly RawLog[]): V1PoolHistory[] {
  const next = history.map((pool) => ({
    chainId: pool.chainId,
    symbol: pool.symbol,
    deposits: [...pool.deposits],
    withdrawals: [...pool.withdrawals],
    ragequits: [...pool.ragequits],
    leaves: [...pool.leaves],
  }));
  const byAddress = new Map(next.map((pool) => [v1PoolOf(pool).pool.toLowerCase(), pool]));
  const ordered = logs
    .map((log) => ({ log, block: BigInt(log.blockNumber), index: Number(BigInt(log.logIndex)) }))
    .sort((a, b) => (a.block === b.block ? a.index - b.index : a.block < b.block ? -1 : 1));
  for (const { log, block, index } of ordered) {
    const pool = byAddress.get(log.address.toLowerCase());
    if (!pool || log.removed) continue;
    const event = decodeEventLog({ abi: EVENTS, topics: log.topics as [Hex, ...Hex[]], data: log.data });
    const at = { blockNumber: block, transactionHash: log.transactionHash };
    // A deposit and a withdrawal each insert the one leaf they name, so their
    // order is the tree's. An exit inserts none.
    if (event.eventName === 'Deposited') {
      const a = event.args;
      pool.deposits.push({
        depositor: a._depositor, commitment: a._commitment, label: a._label, value: a._value,
        precommitment: a._precommitmentHash, logIndex: index, ...at,
      });
      pool.leaves.push(a._commitment);
    } else if (event.eventName === 'Withdrawn') {
      const a = event.args;
      pool.withdrawals.push({ withdrawn: a._value, spentNullifier: a._spentNullifier, newCommitment: a._newCommitment, ...at });
      pool.leaves.push(a._newCommitment);
    } else {
      const a = event.args;
      pool.ragequits.push({ ragequitter: a._ragequitter, commitment: a._commitment, label: a._label, value: a._value, ...at });
    }
  }
  return next;
}

/** Two approval lists behind one root: every label once, in ascending order. */
export function mergeLists(a: readonly bigint[], b: readonly bigint[]): bigint[] {
  return [...new Set([...a, ...b])].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
}
