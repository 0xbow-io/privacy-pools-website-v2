import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import {
  PayerOnlyKeysError,
  canShieldWithoutSignIn,
  createPayerOnlyKeystoreManager,
  payerDepositRecipient,
  payerLaunchStillCurrent,
  payerSessionKey,
} from '../payer-deposit';
import { recipientRegistrationHint } from '../recipient-registration-hint';

const PAYER = '0x1111111111111111111111111111111111111111';
const RECIPIENT = '0x2222222222222222222222222222222222222222';

const base = {
  keysReady: false,
  isSui: false,
  isStellar: false,
  identityMode: 'wallet' as const,
  recipientAddress: RECIPIENT,
  payerAddress: PAYER,
};

describe('canShieldWithoutSignIn', () => {
  test('a deposit for someone else needs no sign-in', () => {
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

  test('signed in, account key, Sui/Stellar or no wallet: not this path', () => {
    expect(canShieldWithoutSignIn({ ...base, keysReady: true })).toBe(false);
    expect(canShieldWithoutSignIn({ ...base, identityMode: 'key' })).toBe(false);
    expect(canShieldWithoutSignIn({ ...base, isSui: true })).toBe(false);
    expect(canShieldWithoutSignIn({ ...base, isStellar: true })).toBe(false);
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
  for (const read of reads) {
    let thrown: unknown;
    try { read(); } catch (e) { thrown = e; }
    expect(thrown).toBeInstanceOf(PayerOnlyKeysError);
  }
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
    const thrown = await deposit.prepareDeposit({ tokenId: TOKEN, value: '0x64' } as never).then(() => null, (e: unknown) => e);
    expect(thrown).toBeInstanceOf(PayerOnlyKeysError);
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

  test('a payer launch only uses pinned addresses and previously verified vaults', () => {
    const sdk = readFileSync(new URL('../../components/sdk-provider.tsx', import.meta.url), 'utf8');
    const start = sdk.indexOf('const createPayerDepositSession = useCallback');
    const factory = sdk.slice(start, sdk.indexOf('PAYER_ONLY_SESSIONS.add', start));
    expect(factory).not.toContain('apiClient.getEntrypoints');
    expect(factory).toContain('ACTIVE_DEPLOYMENTS_BY_CHAIN[targetChainId]');
    expect(service).toContain('const configuredYields = payerOnly ? [] : getConfiguredYieldDeployments(chainId);');
    expect(provider).toContain('const payerPoolChainId = crossChainPoolIdRef.current ?? chainId;');
    expect(provider).toContain('payerRoute && !yieldVaultUsable(payerPoolChainId, payerRoute.ppUSDC)');
    expect(provider).toContain('payerRoute && !liveDeployment');
  });

  test('the background grid verifies the vaults of every network, so no sign-in is needed for it', () => {
    const feeds = readFileSync(new URL('../public-feeds.ts', import.meta.url), 'utf8');
    const loop = feeds.slice(feeds.indexOf('for (const chainId of supportedEvmChainIds)'), feeds.indexOf('const poolDataChains'));
    expect(loop).toContain('fetch: () => refreshYieldVaultChecks(chainId)');
    const check = readFileSync(new URL('../yield-vault-check.ts', import.meta.url), 'utf8');
    expect(check).toContain('.filter((d) => !yieldVaultUsable(chainId, d.ppUSDC))');
    expect(check).toContain("if (verdicts.includes('unreachable')) throw");
  });

  test('edits to either side of the quote or the exact share target cancel a pending launch', () => {
    const hub = readFileSync(new URL('../../components/home/action-hub.tsx', import.meta.url), 'utf8');
    const start = hub.indexOf('const payerIntent =');
    const intent = hub.slice(start, hub.indexOf('cancelPayerLaunch();', start));
    for (const field of ['shieldQuoteKey', 'payMeta.symbol', 'shieldRecipient', 'shieldExactShares', 'useLayoutEffect']) {
      expect(intent).toContain(field);
    }
    const quote = hub.slice(hub.indexOf('const shieldQuoteKey ='), hub.indexOf('const [rawShieldQuote'));
    for (const field of ['chainId', 'connectedAddress', 'payTokenAddr', 'amount', 'shieldPool?.chainId', 'shieldPool?.address']) {
      expect(quote).toContain(field);
    }
  });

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

  test('paying with another token or from another network runs on the keyless session too', () => {
    expect(provider).not.toContain('if (payerOnly && (swapDepositActive');
    expect(provider).toContain('...(payerOnly ? { payerAddress: connectedAddress } : {}),');
    expect(provider).toMatch(/if \(!payerOnly\) try \{[^}]*await exportAccount\(depositSession, \{ chainId: depositChainId \}\);/);
    const sdk = readFileSync(new URL('../../components/sdk-provider.tsx', import.meta.url), 'utf8');
    expect(sdk).toContain('? createPayerDepositSession(args.poolChainId, args.payerAddress, swapSourceChain)');
  });

  test('both launches go through the one unlock gate', () => {
    expect(provider.match(/if \(!passUnlockGate\(/g)?.length).toBe(2);
    expect(provider).not.toContain("openSeedDerivationModal({ onSigned: () => startInlineDeposit(options) })");
    expect(provider).not.toContain("openSeedDerivationModal({ onSigned: () => openDepositModal(options) })");
  });

  test('an unregistered recipient while not signed in asks for the sign-in before anything is signed', () => {
    const i = provider.indexOf("if (registration === 'unregistered' && payerOnly) {");
    expect(i).toBeGreaterThan(-1);
    const handoff = provider.slice(i, provider.indexOf("if (registration === 'unregistered')", i));
    expect(handoff).toContain('openSeedDerivationModal();');
    expect(handoff).not.toContain('handleConfirmRef.current()');
    expect(i).toBeLessThan(provider.indexOf('getCommittedManagers().keystoreManager?.getViewingKeyPair()'));
  });
});

test('payer sessions are scoped to wallet, network and vault verification version', () => {
  expect(payerSessionKey(1, PAYER.toUpperCase(), 3)).toBe(payerSessionKey(1, PAYER, 3));
  expect(payerSessionKey(1, PAYER, 3)).not.toBe(payerSessionKey(1, PAYER, 4));
  expect(payerSessionKey(1, PAYER, 3)).not.toBe(payerSessionKey(10, PAYER, 3));
  expect(payerSessionKey(1, PAYER, 3)).not.toBe(payerSessionKey(1, RECIPIENT, 3));
});

test('a payer launch is current only while generation, network and wallet are unchanged', () => {
  const launched = { gen: 3, chainId: 1, payer: PAYER };
  expect(payerLaunchStillCurrent(launched, { gen: 3, chainId: 1, payer: PAYER.toUpperCase().replace('0X', '0x') })).toBe(true);
  expect(payerLaunchStillCurrent(launched, { gen: 4, chainId: 1, payer: PAYER })).toBe(false);
  expect(payerLaunchStillCurrent(launched, { gen: 3, chainId: 10, payer: PAYER })).toBe(false);
  expect(payerLaunchStillCurrent(launched, { gen: 3, chainId: 1, payer: RECIPIENT })).toBe(false);
});

// The production gate, run with stand-ins: a session that lands after the
// launch was cancelled (page change, reset, close, new launch, edited card)
// must never relaunch, so no wallet prompt appears for a stale deposit.
describe('passUnlockGate (production callback)', () => {
  const path = new URL('../../components/deposit-modal-provider.tsx', import.meta.url);
  const ast = ts.createSourceFile('deposit.tsx', readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const callbackOf = (name: string) => {
    let found: ts.Expression | undefined;
    const visit = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) {
        found = (node.initializer as ts.CallExpression).arguments[0];
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
    if (!found) throw new Error(`missing ${name}`);
    return found.getText(ast);
  };
  const gateSource = callbackOf('passUnlockGate');
  const cancelSource = callbackOf('cancelPendingRelaunch');

  function harness() {
    let resolveBuild!: () => void;
    let rejectBuild!: (e: unknown) => void;
    const state = {
      relaunches: 0, seedPrompts: 0, preparing: [] as boolean[], errors: [] as string[], builds: 0,
    };
    const env = {
      keysReadyRef: { current: false },
      isSuiChain: false, isStellar: false, identityMode: 'wallet', connectedAddress: PAYER, chainId: 1,
      canShieldWithoutSignIn, payerSessionKey, payerLaunchStillCurrent, yieldVaultProbeVersion: () => 1,
      payerSessionRef: { current: null },
      payerLaunchGenRef: { current: 0 },
      inlineLaunchGenRef: { current: 0 },
      payerTargetRef: { current: { chainId: 1, payer: PAYER } },
      setPayerPreparing: (v: boolean) => state.preparing.push(v),
      setPendingRelaunch: () => {},
      openSeedDerivationModal: () => { state.seedPrompts += 1; },
      getPayerSession: () => { state.builds += 1; return new Promise<void>((res, rej) => { resolveBuild = res; rejectBuild = rej; }); },
      log: () => {},
      reportDepositError: (m: string) => state.errors.push(m),
    };
    const compile = (src: string) => new Function(...Object.keys(env), ts.transpileModule(`return (${src});`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText)(...Object.values(env));
    const gate = compile(gateSource) as (l: object, r: () => void) => boolean;
    const cancel = compile(cancelSource) as () => void;
    const press = () => gate({ recipientAddress: RECIPIENT }, () => { state.relaunches += 1; });
    return { env, state, gate, cancel, press, resolve: () => resolveBuild(), reject: (e: unknown) => rejectBuild(e) };
  }
  const settle = () => new Promise((r) => setTimeout(r, 0));

  test('builds once, shows preparing, then relaunches', async () => {
    const h = harness();
    expect(h.press()).toBe(false);
    expect(h.state.preparing).toEqual([true]);
    h.resolve();
    await settle();
    expect(h.state.relaunches).toBe(1);
    expect(h.state.preparing).toEqual([true, false]);
    expect(h.state.seedPrompts).toBe(0);
  });

  test('a cancel (page change, reset, close) while building drops the relaunch', async () => {
    const h = harness();
    h.press();
    h.cancel();
    h.resolve();
    await settle();
    expect(h.state.relaunches).toBe(0);
  });

  test('a network or wallet change while building drops the relaunch', async () => {
    for (const moved of [{ chainId: 10, payer: PAYER }, { chainId: 1, payer: RECIPIENT }]) {
      const h = harness();
      h.press();
      h.env.payerTargetRef.current = moved;
      h.resolve();
      await settle();
      expect(h.state.relaunches).toBe(0);
      expect(h.state.preparing.at(-1)).toBe(false);
    }
  });

  test('a failure after a wallet switch frees the button without showing an obsolete error', async () => {
    const h = harness();
    h.press();
    h.env.payerTargetRef.current = { chainId: 1, payer: RECIPIENT };
    h.reject(new Error('old wallet'));
    await settle();
    expect(h.state.preparing.at(-1)).toBe(false);
    expect(h.state.errors).toEqual([]);
  });

  test('a failed build after a cancel reports nothing', async () => {
    const h = harness();
    h.press();
    h.cancel();
    h.reject(new Error('rpc down'));
    await settle();
    expect(h.state.errors).toEqual([]);
  });

  test('a self shield still asks for the sign-in', () => {
    const h = harness();
    expect(h.gate({ recipientAddress: undefined }, () => {})).toBe(false);
    expect(h.state.seedPrompts).toBe(1);
    expect(h.state.builds).toBe(0);
  });
});

test('exportAccount refuses payer-only sessions', () => {
  const sdk = readFileSync(new URL('../../components/sdk-provider.tsx', import.meta.url), 'utf8');
  expect(sdk).toContain('PAYER_ONLY_SESSIONS.add(session as unknown as object);');
  const exportStart = sdk.indexOf('const exportAccount = useCallback(');
  const refusal = sdk.indexOf('if (PAYER_ONLY_SESSIONS.has(sessionToExport))', exportStart);
  expect(refusal).toBeGreaterThan(exportStart);
  expect(refusal).toBeLessThan(sdk.indexOf('saveStoredAccountExport(data', exportStart));
});
