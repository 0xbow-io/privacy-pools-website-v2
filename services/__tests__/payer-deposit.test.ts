import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  PayerOnlyKeysError,
  canShieldWithoutSignIn,
  createPayerOnlyKeystoreManager,
  payerDepositRecipient,
} from '../payer-deposit';
import { recipientRegistrationHint } from '../recipient-registration-hint';

const PAYER = '0x1111111111111111111111111111111111111111';
const RECIPIENT = '0x2222222222222222222222222222222222222222';

const base = {
  keysReady: false,
  isSui: false,
  identityMode: 'wallet' as const,
  recipientAddress: RECIPIENT,
  payerAddress: PAYER,
  convertsPayToken: false,
  crossChain: false,
};

describe('canShieldWithoutSignIn', () => {
  test('a deposit for someone else in the pool token needs no sign-in', () => {
    expect(canShieldWithoutSignIn(base)).toBe(true);
  });

  test('shielding to yourself still asks for the sign-in', () => {
    expect(canShieldWithoutSignIn({ ...base, recipientAddress: undefined })).toBe(false);
    expect(canShieldWithoutSignIn({ ...base, recipientAddress: '' })).toBe(false);
    expect(canShieldWithoutSignIn({ ...base, recipientAddress: PAYER.toUpperCase().replace('0X', '0x') })).toBe(false);
  });

  test('a malformed or zero recipient is not a deposit for someone else', () => {
    expect(canShieldWithoutSignIn({ ...base, recipientAddress: '0x1234' })).toBe(false);
    expect(canShieldWithoutSignIn({ ...base, recipientAddress: '0x0000000000000000000000000000000000000000' })).toBe(false);
  });

  test('paying with another token or from another network still asks for the sign-in', () => {
    expect(canShieldWithoutSignIn({ ...base, convertsPayToken: true })).toBe(false);
    expect(canShieldWithoutSignIn({ ...base, crossChain: true })).toBe(false);
  });

  test('signed in, account key, Sui/Stellar or no wallet: not this path', () => {
    expect(canShieldWithoutSignIn({ ...base, keysReady: true })).toBe(false);
    expect(canShieldWithoutSignIn({ ...base, identityMode: 'key' })).toBe(false);
    expect(canShieldWithoutSignIn({ ...base, isSui: true })).toBe(false);
    expect(canShieldWithoutSignIn({ ...base, payerAddress: undefined })).toBe(false);
  });
});

test('payerDepositRecipient normalizes and drops the payer itself', () => {
  expect(payerDepositRecipient(` ${RECIPIENT.toUpperCase().replace('0X', '0x')} `, PAYER)).toBe(RECIPIENT);
  expect(payerDepositRecipient(PAYER, PAYER)).toBeNull();
  expect(payerDepositRecipient(undefined, PAYER)).toBeNull();
});

test('the payer-only keystore holds no key: every read throws', () => {
  const km = createPayerOnlyKeystoreManager();
  const reads: (() => unknown)[] = [
    () => km.getViewingKeyPair(),
    () => km.getPrivateNullifyingKey(),
    () => km.getPrivateRevocableKey(),
    () => km.getRevocableKeyIndex(),
    () => km.isRegistered(1),
    () => km.markRegistered(1),
    () => km.applyRotation('0x1', '0x2'),
  ];
  for (const read of reads) expect(read).toThrow(PayerOnlyKeysError);
});

// The claim this whole change rests on, checked against the vendored SDK's own
// deposit delegate rather than restated: with a keystore that holds nothing,
// a deposit FOR someone else prepares, and a deposit for yourself refuses.
describe('SDK deposit delegate with the payer-only keystore', () => {
  const ENTRYPOINT = '0x3333333333333333333333333333333333333333';
  const TOKEN = '0x4444444444444444444444444444444444444444';
  const hex = (n: number) => `0x${n.toString(16).padStart(64, '0')}`;
  const touched: string[] = [];
  const throwing = (name: string) => new Proxy({}, {
    get: (_t, prop) => {
      if (prop === 'then' || typeof prop === 'symbol') return undefined;
      return () => { touched.push(`${name}.${String(prop)}`); throw new Error(`${name}.${String(prop)} must not be used`); };
    },
  });

  async function build() {
    const { PoolSessionDeposit, AddressSchema, EvmAddressFieldConverter, EvmAddressEqualityComparator, EvmContextHashService, EvmPreparedTxVerifier } = await import('@privacy-pools-v2/sdk');
    let secret = 1;
    const viewingKeyReads: string[] = [];
    const deposit = new PoolSessionDeposit({
      ownerAddress: PAYER,
      cryptoService: {
        generateSecret: () => hex(secret++),
        generateEphemeralKeyPair: () => ({ privateKey: hex(7), publicKey: hex(8) }),
        ecdh: () => hex(9),
        encrypt: () => '0xabcd',
      },
      witnessPreparationService: { buildDepositWitness: async (w: { noteAddressHash: string }) => ({ ...w }) },
      proofService: { proveDeposit: async () => ({}), formatForChain: () => ({}) },
      entrypointInteractor: {
        getAddress: () => ENTRYPOINT,
        getAssetConfig: async () => ({ enabled: true, minAmount: '0x0', vettingFeeBPS: '0x0' }),
        encodeDeposit: async () => ({ to: ENTRYPOINT, data: '0xdead', value: '0x0' }),
        getAllowance: async () => '0x0',
        encodeApprove: async () => ({ to: TOKEN, data: '0xbeef', value: '0x0' }),
      },
      noteManager: throwing('noteManager'),
      aspClient: { getASPPublicKey: async () => hex(10) },
      keystoreManager: createPayerOnlyKeystoreManager(),
      keystoreInteractor: { getViewingKey: async (addr: string) => { viewingKeyReads.push(addr); return hex(11); } },
      noteComputationService: {
        computeNoteAddressHash: () => hex(20),
        computePrecommitment: () => hex(21),
        computeLabel: () => hex(22),
        computeFullCommitment: () => hex(23),
        generateNoteData: () => ({ hint: hex(30), data: '0x02' }),
      },
      poolVaultInteractor: throwing('poolVaultInteractor'),
      rpcInteractor: throwing('rpcInteractor'),
      contextHashService: new EvmContextHashService(),
      preparedTxVerifier: new EvmPreparedTxVerifier(),
      addressFieldConverter: new EvmAddressFieldConverter(),
      addressEqualityComparator: new EvmAddressEqualityComparator(),
      addressSchema: AddressSchema,
    } as never);
    return { deposit, viewingKeyReads };
  }

  test('a deposit for a registered recipient prepares without any key of the payer', async () => {
    const { deposit, viewingKeyReads } = await build();
    const prepared = await deposit.prepareDepositFor({
      tokenId: TOKEN,
      value: '0x64',
      discoveryData: { evmAddress: RECIPIENT },
    } as never);
    expect(prepared.pendingNote.isOwned).toBe(false);
    expect(prepared.pendingNote.ownerAddress.toLowerCase()).toBe(RECIPIENT);
    expect(viewingKeyReads).toEqual([RECIPIENT]);
    expect(touched).toEqual([]);
  });

  test('a deposit for yourself on the same session refuses before any proof', async () => {
    const { deposit } = await build();
    await expect(deposit.prepareDeposit({ tokenId: TOKEN, value: '0x64' } as never)).rejects.toThrow(PayerOnlyKeysError);
  });
});

describe('recipient hint when not signed in', () => {
  test('a registered recipient says no sign-in is needed', () => {
    const hint = recipientRegistrationHint('registered', 'Ethereum', false);
    expect(hint?.text).toContain('No sign-in needed');
    expect(recipientRegistrationHint('registered', 'Ethereum')?.text).not.toContain('No sign-in');
  });

  test('an unregistered recipient says the claim link needs the sign-in', () => {
    expect(recipientRegistrationHint('unregistered', 'Ethereum', false)?.text).toContain('Sign in to send them');
    expect(recipientRegistrationHint('unregistered', 'Ethereum', true)?.text).toContain('You’ll get a one-time claim link');
  });

  test('copy has no em dash and no semicolon', () => {
    for (const state of ['registered', 'unregistered'] as const) {
      for (const signedIn of [true, false]) {
        const text = recipientRegistrationHint(state, 'Ethereum', signedIn)?.text ?? '';
        expect(text).not.toContain('—');
        expect(text).not.toContain(';');
      }
    }
  });
});

describe('wiring (source)', () => {
  const service = readFileSync(new URL('../pool-session-service.ts', import.meta.url), 'utf8');
  const provider = readFileSync(new URL('../../components/deposit-modal-provider.tsx', import.meta.url), 'utf8');

  test('a payer-only session never touches the stored payment requests', () => {
    expect(service).toContain('const keystoreManager = payerOnly ? createPayerOnlyKeystoreManager() : params.keystoreManager;');
    expect(service).toMatch(/if \(!payerOnly\) \{\s*await migratePaymentRequestStateToOwner/);
    expect(service).toContain('payerOnly ? new InMemoryStorageService() : getSdkStorageService()');
    expect(service).toContain('if (!payerOnly) try {\n    await paymentRequestService.loadFromStorage();');
  });

  test('a payer-only deposit never exports an account or checks our own unlock', () => {
    expect(provider).toContain('if (!payerOnly) await assertCanDeposit(chainId);');
    const exports = provider.match(/await exportAccount\(session\);/g) ?? [];
    expect(exports.length).toBe(2);
    expect(provider.match(/if \(!payerOnly\) \{\s*const (prepared|confirmed)Account = await session\.exportAccount\(\);/g)?.length).toBe(2);
  });

  test('both launches go through the one unlock gate', () => {
    expect(provider.match(/if \(!passUnlockGate\(/g)?.length).toBe(2);
    expect(provider).not.toContain("openSeedDerivationModal({ onSigned: () => startInlineDeposit(options) })");
    expect(provider).not.toContain("openSeedDerivationModal({ onSigned: () => openDepositModal(options) })");
  });

  test('an unregistered recipient while not signed in asks for the sign-in before anything is signed', () => {
    const i = provider.indexOf("if (registration === 'unregistered' && payerOnly) {");
    expect(i).toBeGreaterThan(-1);
    expect(i).toBeLessThan(provider.indexOf('getCommittedManagers().keystoreManager?.getViewingKeyPair()'));
  });
});
