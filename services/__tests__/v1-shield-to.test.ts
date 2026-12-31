import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { APP_IDENTIFIER } from '@privacy-pools-v2/sdk';
import { keccak256, recoverTypedDataAddress, toBytes, toHex } from 'viem';
import { decodeAccountKey, encodeAccountKey } from '@/services/account-key';
import { readMoveAmount } from '@/services/v1-move/amount';
import { COMMON_FROM, rareAmount } from '@/services/v1-move/common-amount';
import type { V1PoolHistory } from '@/services/v1-move/types';
import { decodePendingMoves, encodePendingMoves, type PendingMove } from '@/services/v1-move/pending';
import { readAccountAddress, readShieldTo } from '@/services/v1-move/shield-to';
import { keyRegistrationTypedData, signKeyRegistration, v2KeyOf, v2UnlockTypedData } from '@/services/v1-move/v2-key';

const PHRASE = 'test test test test test test test test test test test junk';
const OWNER = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const OTHER = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';

describe('the account made from a v1 phrase', () => {
  test('is the first address of the phrase, the one a wallet shows', async () => {
    expect((await v2KeyOf(PHRASE)).address).toBe(OWNER);
  });

  test('unlocks with the message a wallet signs here', () => {
    // services/sdk-setup.ts cannot load here, so its text and the SDK's own name are compared.
    const source = readFileSync('services/sdk-setup.ts', 'utf8');
    const { domain, message, types, primaryType } = v2UnlockTypedData(OWNER);
    expect(source).toContain(`'${message.purpose}'`);
    expect(source).toContain("const addressHash = keccak256(toBytes(signerAddress)) as Hex;");
    expect(source).toContain(`name: '${domain.name}',\n      version: '${domain.version}',\n      verifyingContract: '${domain.verifyingContract}' as Address,\n      salt,`);
    expect(source).toContain("SecretDerivation: [\n        { name: 'purpose', type: 'string' },\n        { name: 'addressHash', type: 'bytes32' },\n      ],");
    expect(domain.salt).toBe(keccak256(toHex(APP_IDENTIFIER)));
    expect(message.addressHash).toBe(keccak256(toBytes(OWNER)));
    expect([Object.keys(types), primaryType]).toEqual([['SecretDerivation'], 'SecretDerivation']);
  });

  test('gives the same account key every time, one the sign-in form takes', async () => {
    const key = await v2KeyOf(PHRASE);
    expect(await v2KeyOf(PHRASE)).toEqual(key);
    expect(decodeAccountKey(encodeAccountKey(key))).toEqual(key);
    expect(await recoverTypedDataAddress({ ...v2UnlockTypedData(OWNER), signature: key.signature })).toBe(OWNER);
  });

  test('signs a registration for one chain only', async () => {
    const registration = { chainId: 1, keystore: OTHER, authDigest: 5n, nullifyingKeyHash: 7n, deadline: 9n } as const;
    const signature = await signKeyRegistration(PHRASE, registration);
    const signer = (chainId: number) => recoverTypedDataAddress({ ...keyRegistrationTypedData(OWNER, { ...registration, chainId }), signature });
    expect(await signer(1)).toBe(OWNER);
    expect(await signer(10)).not.toBe(OWNER);
  });
});

describe('the account a move ends in', () => {
  const move: PendingMove = { chainId: 1, symbol: 'ETH', received: 5n, recipient: OTHER, published: 6n, startedAt: 7 };

  test('survives a reload', () => {
    const moves: PendingMove[] = [move, { ...move, to: { kind: 'other', address: OWNER } }, { ...move, to: { kind: 'v1-key', address: OWNER } }];
    expect(decodePendingMoves(encodePendingMoves(moves))).toEqual(moves);
  });

  test('is not stored once the move is shielded, nor read back from an older record', () => {
    const done: PendingMove = { ...move, shielded: true };
    const raw = encodePendingMoves([{ ...done, to: { kind: 'other', address: OWNER } }]);
    expect(raw).not.toContain(OWNER);
    expect(decodePendingMoves(raw)).toEqual([{ ...done, went: 'other' }]);
    expect(encodePendingMoves(decodePendingMoves(raw))).toBe(raw);
    const [stored] = JSON.parse(raw) as object[];
    expect(decodePendingMoves(JSON.stringify([{ ...stored, to: { kind: 'v1-key', address: OWNER } }]))).toEqual([{ ...done, went: 'v1-key' }]);
  });

  test('a record whose account cannot be read is not used', () => {
    for (const to of [null, {}, { kind: 'mine', address: OWNER }, { kind: 'other', address: '0x1' }]) {
      expect(readShieldTo(to)).toBeNull();
      const [one] = JSON.parse(encodePendingMoves([move])) as object[];
      expect(decodePendingMoves(JSON.stringify([{ ...one, to }]))).toEqual([]);
    }
  });

  test('takes a real address only', () => {
    expect(readAccountAddress(` ${OWNER} `)).toBe(OWNER);
    for (const bad of ['', 'vitalik.eth', '0x0000000000000000000000000000000000000000', OWNER.replace('f39F', 'F39f')]) expect(readAccountAddress(bad)).toBeNull();
  });
});

describe('how much of a deposit moves', () => {
  const read = (typed: string | null) => readMoveAmount(typed, 1_500_000n, 6);

  test('all of it unless something is typed', () => {
    expect(read(null)).toEqual({ ok: true, amount: 1_500_000n, left: 0n });
    expect(read('1.5')).toEqual({ ok: true, amount: 1_500_000n, left: 0n });
    expect(read('.4')).toEqual({ ok: true, amount: 400_000n, left: 1_100_000n });
  });

  test('never more than it has, and never rounded', () => {
    for (const typed of ['1.500001', '2', '0.1234567', '1e3', '-1', '1,5', '0x1']) { const found = read(typed); expect(found.ok ? null : found.reason).toBeTruthy(); }
    for (const typed of ['', '.', '0', '0.0']) expect(read(typed)).toEqual({ ok: false, reason: null });
  });
});

describe('an amount few others have', () => {
  const pool = (chainId: number, values: bigint[]): V1PoolHistory => ({
    chainId, symbol: 'ETH', withdrawals: [], ragequits: [], leaves: [],
    deposits: values.map((value, i) => ({
      value, depositor: OTHER, commitment: BigInt(i), label: BigInt(i), precommitment: 0n, blockNumber: 1n, transactionHash: '0x1', logIndex: i,
    })),
  });
  const times = (value: bigint, count: number) => Array.from({ length: count }, () => value);
  const pools = [pool(1, [...times(100n, COMMON_FROM), ...times(500n, COMMON_FROM + 3), ...times(700n, COMMON_FROM - 1), 640n]), pool(10, times(640n, 20))];
  const ask = (balance: bigint, amount = balance, minimum: bigint | null = 50n) => rareAmount(pools, { chainId: 1, symbol: 'ETH', balance, amount, minimum });

  test('is told apart from a common one, in its own pool only', () => {
    expect(ask(500n)).toBeNull();
    expect(ask(640n, 500n)).toBeNull();
    expect(ask(700n)).toEqual({ instead: 500n });
    expect(ask(640n)).toEqual({ instead: 500n });
  });

  test('a whole deposit does not count itself', () => {
    const same = [pool(1, times(100n, COMMON_FROM))];
    const of = { chainId: 1, symbol: 'ETH', amount: 100n, minimum: null } as const;
    expect(rareAmount(same, { ...of, balance: 100n })).toEqual({ instead: null });
    expect(rareAmount(same, { ...of, balance: 300n })).toBeNull();
  });

  test('the one to move instead leaves nothing too small on either side', () => {
    expect(ask(540n)).toEqual({ instead: 100n });
    expect(ask(540n, 540n, null)).toEqual({ instead: 500n });
    expect(ask(500n, 450n)).toEqual({ instead: 500n });
    expect(ask(120n)).toEqual({ instead: null });
    expect(ask(640n, 640n, 200n)).toEqual({ instead: null });
  });

  test('says nothing while the history is unread', () => {
    const of = { chainId: 1, symbol: 'ETH', balance: 640n, amount: 640n, minimum: 50n } as const;
    expect(rareAmount(undefined, of)).toBeNull();
    expect(rareAmount([pool(1, [])], of)).toBeNull();
    expect(rareAmount(pools, { ...of, chainId: 42161 })).toBeNull();
  });
});
