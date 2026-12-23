import { describe, expect, test } from 'bun:test';
import type { Hash, NotePoints, PointsSummary } from '@privacy-pools-v2/sdk';

import {
  aggregatePoints,
  exitApproval,
  formatCohort,
  formatCountdown,
  formatPoints,
  pointsBreakdown,
  pointsTotal,
  type PointsRow,
  toPointsNoteInputs,
} from '@/services/points';

const ETH = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const ONE = 10n ** 18n;

const symbols = new Map([
  [ETH.toLowerCase(), 'ETH'],
  [USDC.toLowerCase(), 'USDC'],
]);

describe('toPointsNoteInputs', () => {
  const base = { tokenId: ETH, value: '0xde0b6b3a7640000', createdAtBlock: '0x68000000' };

  test('maps note status onto ASP status and spent state', () => {
    const inputs = toPointsNoteInputs(
      [
        { ...base, commitment: 'a', status: 'ACTIVE' },
        { ...base, commitment: 'b', status: 'PENDING' },
        { ...base, commitment: 'c', status: 'REJECTED' },
        { ...base, commitment: 'd', status: 'SPENT' },
        { ...base, commitment: 'e', status: 'INACTIVE' },
      ],
      (c) => (c === 'd' ? 1_800_000_000 : null),
      () => null,
    );
    expect(inputs.map((n) => [n.commitment, n.aspStatus, n.spentAt])).toEqual([
      ['a', 'approved', null],
      ['b', 'pending', null],
      ['c', 'declined', null],
      ['d', 'approved', 1_800_000_000n],
    ]);
    expect(inputs[0].value).toBe(ONE);
    expect(inputs[0].createdAt).toBe(0x68000000n);
  });

  test('a spent note with no known spend time is sent as "unknown", never as still held', () => {
    const inputs = toPointsNoteInputs(
      [
        { ...base, commitment: 'x', status: 'SPENT' },
        { ...base, commitment: 'y', status: 'EXITED' },
        { ...base, commitment: 'z', status: 'EXIT_PENDING' },
      ],
      () => null,
      () => true,
    );
    expect(inputs.map((n) => n.spentAt)).toEqual(['unknown', 'unknown', 'unknown']);
  });

  test('an unspent note is sent with spentAt null even if a spend time is recorded', () => {
    const [input] = toPointsNoteInputs([{ ...base, commitment: 'x', status: 'ACTIVE' }], () => 1_800_000_000, () => null);
    expect(input.spentAt).toBeNull();
  });

  test('a missing creation time is sent as 0, which the SDK reports as unknown', () => {
    const [input] = toPointsNoteInputs([{ ...base, commitment: 'x', status: 'ACTIVE', createdAtBlock: null }], () => null, () => null);
    expect(input.createdAt).toBe(0n);
  });

  test('skips zero and unparsable values', () => {
    const inputs = toPointsNoteInputs(
      [
        { ...base, commitment: 'z', status: 'ACTIVE', value: '0x0' },
        { ...base, commitment: 'q', status: 'ACTIVE', value: 'nope' },
      ],
      () => null,
      () => null,
    );
    expect(inputs).toHaveLength(0);
  });

  const EXIT = 1_800_000_000;
  const hashLabel = (label: string) => `hash:${label}`;
  const approvedLabels = new Set(['hash:0x01']);

  for (const status of ['EXITED', 'EXIT_PENDING']) test(`${status} of an approved deposit counts up to the exit`, () => {
    const inputs = toPointsNoteInputs(
      [{ ...base, commitment: 'x', status, label: '0x01' }],
      () => EXIT,
      (n) => exitApproval(n, approvedLabels, hashLabel),
    );
    expect(inputs.map((n) => [n.aspStatus, n.spentAt])).toEqual([['approved', BigInt(EXIT)]]);
  });

  for (const status of ['EXITED', 'EXIT_PENDING']) test(`${status} of a deposit that was never approved is left out, even with no spend time`, () => {
    for (const spentAt of [EXIT, null]) {
      const inputs = toPointsNoteInputs(
        [{ ...base, commitment: 'x', status, label: '0x02' }],
        () => spentAt,
        (n) => exitApproval(n, approvedLabels, hashLabel),
      );
      expect(inputs).toHaveLength(0);
    }
  });

  test('an exit whose approval is not known is reported as unknown, never counted', () => {
    for (const [label, approved] of [['0x01', null], [undefined, approvedLabels], ['nope', approvedLabels]] as const) {
      const inputs = toPointsNoteInputs(
        [{ ...base, commitment: 'x', status: 'EXITED', label }],
        () => EXIT,
        (n) => exitApproval(n, approved, hashLabel),
      );
      expect(inputs.map((n) => n.spentAt)).toEqual(['unknown']);
    }
  });

  test('a spent note does not consult exit approval: only approved notes can be spent', () => {
    const inputs = toPointsNoteInputs([{ ...base, commitment: 'x', status: 'SPENT' }], () => EXIT, () => false);
    expect(inputs.map((n) => [n.aspStatus, n.spentAt])).toEqual([['approved', BigInt(EXIT)]]);
  });
});

function note(
  partial: Omit<Partial<NotePoints>, 'commitment'> & Pick<NotePoints, 'status'> & { commitment: string },
): NotePoints {
  return {
    tokenId: USDC,
    claimable: 0n,
    pending: 0n,
    estimated: 0n,
    activatesAt: null,
    cohortBps: 60_000,
    pointsPerDay: 0n,
    perEpoch: [],
    ...partial,
    commitment: partial.commitment as Hash,
  };
}

function summary(notes: NotePoints[]): PointsSummary {
  const claimable = notes.reduce((s, n) => s + n.claimable, 0n);
  const pending = notes.reduce((s, n) => s + n.pending, 0n);
  const estimated = notes.reduce((s, n) => s + n.estimated, 0n);
  return {
    claimable,
    pending,
    estimated,
    total: claimable + pending + estimated,
    pointsPerDay: notes.reduce((s, n) => s + n.pointsPerDay, 0n),
    byTokenId: {},
    notes,
  };
}

function chain(chainId: number, notes: NotePoints[], pending: string[] = [], latestEpoch: bigint | null = 1n) {
  return { chainId, summary: summary(notes), symbols, pendingCommitments: new Set(pending), latestEpoch };
}

describe('aggregatePoints', () => {
  test('sums across chains and keeps the same tokenId apart per chain', () => {
    const totals = aggregatePoints([
      chain(1, [note({ commitment: 'a', status: 'accruing', tokenId: ETH, claimable: 5n * ONE, estimated: ONE, pointsPerDay: ONE })]),
      chain(10, [note({ commitment: 'b', status: 'accruing', tokenId: ETH, claimable: 2n * ONE, pointsPerDay: ONE })], [], 3n),
    ]);
    expect(totals.claimable).toBe(7n * ONE);
    expect(totals.estimated).toBe(ONE);
    expect(totals.pointsPerDay).toBe(2n * ONE);
    expect(totals.latestEpoch).toBe(3n);
    expect(totals.rows.map((r) => r.key)).toEqual([`1:${ETH.toLowerCase()}`, `10:${ETH.toLowerCase()}`]);
  });

  test('a row carries the range of its live notes\' cohorts, ignoring closed ones', () => {
    const totals = aggregatePoints([chain(1, [
      note({ commitment: 'a', status: 'accruing', cohortBps: 60_000 }),
      note({ commitment: 'b', status: 'accruing', cohortBps: 20_000 }),
      note({ commitment: 'c', status: 'closed', cohortBps: 10_000, claimable: ONE }),
    ])]);
    expect(totals.rows[0].cohortBps).toEqual({ min: 20_000, max: 60_000 });
    expect(formatCohort(totals.rows[0].cohortBps)).toBe('2×–6×');
  });

  test('a row reads accruing if any note accrues, and keeps the earliest activation', () => {
    const totals = aggregatePoints([chain(1, [
      note({ commitment: 'a', status: 'activating', activatesAt: 300n }),
      note({ commitment: 'b', status: 'accruing', pointsPerDay: ONE }),
      note({ commitment: 'c', status: 'activating', activatesAt: 200n }),
    ])]);
    expect(totals.rows).toHaveLength(1);
    expect(totals.rows[0].status).toBe('accruing');
    expect(totals.rows[0].activatesAt).toBe(200);
  });

  test('counts unknown-time notes apart, drops ineligible, marks pending as under review', () => {
    const totals = aggregatePoints([chain(1, [
      note({ commitment: 'u', status: 'unknown-time' }),
      note({ commitment: 'p', status: 'accruing', pending: ONE }),
      note({ commitment: 'd', status: 'ineligible' }),
    ], ['p'])]);
    expect(totals.unknownTimeCount).toBe(1);
    expect(totals.rows.map((r) => [r.symbol, r.status])).toEqual([['USDC', 'pending-review']]);
  });

  test('pending-review points stay out of claimable at every level', () => {
    const totals = aggregatePoints([
      chain(1, [
        note({ commitment: 'a', status: 'accruing', claimable: 3n * ONE, estimated: ONE }),
        note({ commitment: 'p', status: 'accruing', pending: 2n * ONE, estimated: ONE }),
      ], ['p']),
      chain(10, [note({ commitment: 'q', status: 'closed', tokenId: ETH, pending: 5n * ONE })]),
    ]);
    expect(totals.claimable).toBe(3n * ONE);
    expect(totals.pending).toBe(7n * ONE);
    expect(totals.estimated).toBe(2n * ONE);
    expect(pointsTotal(totals)).toBe(12n * ONE);
    const usdc = totals.rows.find((r) => r.chainId === 1)!;
    expect([usdc.status, usdc.claimable, usdc.pending, usdc.estimated]).toEqual(['accruing', 3n * ONE, 2n * ONE, 2n * ONE]);
    // A closed row that earned only pending points is still shown, and as nothing claimable.
    const eth = totals.rows.find((r) => r.chainId === 10)!;
    expect([eth.status, eth.claimable, eth.pending]).toEqual(['closed', 0n, 5n * ONE]);
  });

  test('a note with pending points reads as under review even without the pending set', () => {
    const totals = aggregatePoints([chain(1, [note({ commitment: 'p', status: 'accruing', pending: ONE })])]);
    expect(totals.rows[0].status).toBe('pending-review');
    expect(totals.claimable).toBe(0n);
  });

  test('drops closed rows that earned nothing', () => {
    expect(aggregatePoints([chain(1, [note({ commitment: 'a', status: 'closed' })])]).rows).toHaveLength(0);
  });
});

describe('pointsBreakdown', () => {
  const SIX = { min: 60_000, max: 60_000 };
  const row = (key: string, points: bigint, over: Partial<PointsRow> = {}): PointsRow => ({
    key, chainId: 1, tokenId: ETH.toLowerCase(), symbol: 'ETH', claimable: 0n, pending: 0n, estimated: points,
    pointsPerDay: ONE, status: 'accruing', cohortBps: SIX, activatesAt: null, ...over,
  });
  const closed = (key: string, points: bigint) => row(key, points, { status: 'closed', cohortBps: null, pointsPerDay: 0n });
  const keys = (rows: readonly PointsRow[]) => rows.map((r) => r.key);

  test('folds two small positions and every closed one, and the lines still add up', () => {
    const rows = [row('a', 5n * ONE), row('b', ONE / 2n), row('c', ONE / 4n), closed('d', 200n * ONE), closed('e', ONE / 8n)];
    const out = pointsBreakdown(rows);
    expect(keys(out.rows)).toEqual(['a']);
    expect(out.small).toEqual({ count: 2, points: ONE / 2n + ONE / 4n, pointsPerDay: 2n * ONE });
    expect(out.closed).toEqual({ count: 2, points: 200n * ONE + ONE / 8n, pointsPerDay: 0n });
    const listed = out.rows.reduce((sum, r) => sum + pointsTotal(r), 0n);
    expect(listed + out.small!.points + out.closed!.points).toBe(rows.reduce((sum, r) => sum + pointsTotal(r), 0n));
  });

  test('lists a single small position, and lists them all when none is bigger', () => {
    expect(pointsBreakdown([row('a', 5n * ONE), row('b', 1n)])).toMatchObject({ small: null });
    const tiny = pointsBreakdown([row('a', 2n), row('b', 1n), closed('c', 9n * ONE)]);
    expect(keys(tiny.rows)).toEqual(['a', 'b']);
    expect(tiny.small).toBeNull();
  });

  test('never folds a position that is under review or not earning yet', () => {
    const rows = [
      row('a', 5n * ONE), row('b', 1n), row('c', 1n),
      row('new', 0n, { status: 'activating', activatesAt: 300 }),
      row('review', 0n, { status: 'pending-review' }),
      row('part', 0n, { pending: 1n }),
    ];
    const out = pointsBreakdown(rows);
    expect(keys(out.rows)).toEqual(['a', 'new', 'review', 'part']);
    expect(out.small?.count).toBe(2);
  });

  test('exactly one point is not small', () => {
    expect(keys(pointsBreakdown([row('a', ONE), row('b', ONE), row('c', 0n)]).rows)).toEqual(['a', 'b', 'c']);
  });

  test('the early rate covers every open position, as one number or a range, and ignores closed ones', () => {
    const rate = (min: number, max = min) => ({ cohortBps: { min, max } });
    const earlyRate = (...rows: PointsRow[]) => pointsBreakdown(rows).earlyRate;
    expect(earlyRate(row('a', ONE), row('b', ONE), closed('c', ONE))).toEqual(SIX);
    expect(earlyRate(row('a', ONE), row('b', ONE, rate(40_000)))).toEqual({ min: 40_000, max: 60_000 });
    expect(earlyRate(row('a', ONE, rate(20_000, 60_000)))).toEqual({ min: 20_000, max: 60_000 });
    expect(earlyRate(row('a', ONE), row('b', 1n, rate(10_000)), row('c', 1n))).toEqual({ min: 10_000, max: 60_000 });
    expect(earlyRate(row('a', ONE, rate(10_000)))).toBeNull();
    expect(earlyRate(closed('c', ONE))).toBeNull();
  });
});

describe('formatting', () => {
  test('formatPoints', () => {
    expect(formatPoints(0n)).toBe('0');
    expect(formatPoints(1n)).toBe('<1');
    expect(formatPoints(ONE - 1n)).toBe('<1');
    expect(formatPoints(ONE + ONE / 4n)).toBe('1');
    expect(formatPoints(138_000n * ONE)).toBe('138,000');
  });

  test('formatCohort', () => {
    expect(formatCohort(null)).toBe('');
    expect(formatCohort({ min: 60_000, max: 60_000 })).toBe('6×');
    expect(formatCohort({ min: 15_000, max: 15_000 })).toBe('1.5×');
  });

  test('formatCountdown', () => {
    expect(formatCountdown(59 * 60)).toBe('<1h');
    expect(formatCountdown(5 * 3600)).toBe('5h');
    expect(formatCountdown(3 * 86_400 + 4 * 3600)).toBe('3d 4h');
  });
});
