import { getAccount, getPublicClient, sendTransaction } from '@wagmi/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { encodeFunctionData, isAddressEqual, toHex, type Address, type Hex } from 'viem';
import { useAccount, useConfig } from 'wagmi';

import { checkRecipientRegistration } from '@/components/deposit-modal-provider';
import { useTxActivity } from '@/components/tx-activity-provider';
import { getChainConfig } from '@/config/chains';
import { useChainRouter } from '@/hooks/use-chain-router';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useRequireConnection } from '@/hooks/use-require-connection';
import { encodeAccountKey } from '@/services/account-key';
import { classifyRegistrationError, collectErrorText } from '@/services/gasless-registration';
import { REGISTRATION_INCOMPATIBLE_MESSAGE, REGISTRATION_SYNCING_REFUSAL } from '@/services/keystore-identity-status';
import { KEY_SESSION_DEPOSIT_FOR_COPY } from '@/services/recipient-registration-hint';
import { confirmedRegistration } from '@/services/keystore-registry-events';
import type { ShieldTo } from '@/services/v1-move/shield-to';
import type { KeyRegistration } from '@/services/v1-move/v2-key';
import { priceWalletTx, walletTxAffordable, walletTxFields } from '@/services/wallet-tx-fees';

const REGISTER_ABI = [{
  type: 'function', name: 'setAuthPolicyWithSig', stateMutability: 'nonpayable', outputs: [],
  inputs: [
    { name: '_account', type: 'address' }, { name: '_authDigest', type: 'uint256' }, { name: '_nullifyingKeyHash', type: 'uint256' },
    { name: '_deadline', type: 'uint256' }, { name: '_signature', type: 'bytes' },
  ],
}] as const;
const SIGNATURE_LIFE_S = 3600;
const SESSION_WAIT_MS = 15_000;

/** A message written for the user. */
class Refusal extends Error {}
const chainName = (chainId: number) => getChainConfig(chainId)?.displayName ?? `chain ${chainId}`;

export type V1KeySource = {
  v2Key: () => Promise<{ address: Address; signature: Hex }>;
  signRegistration: (registration: KeyRegistration) => Promise<Hex>;
};

/** Gets the account a move ends in ready, before anything leaves v1. */
export function useV1ShieldTo({ v2Key, signRegistration }: V1KeySource) {
  const pool = usePoolSession();
  const config = useConfig();
  const { address: wallet } = useAccount();
  const { selectChain } = useChainRouter();
  const ensureConnected = useRequireConnection();
  const { beginTx, endTx } = useTxActivity();
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  /** The session as last rendered: signing in replaces everything the callbacks closed over. */
  const latest = useRef(pool);
  useEffect(() => { latest.current = pool; }, [pool]);

  const run = useCallback(async <T,>(work: () => Promise<T>): Promise<T | null> => {
    if (running.current) return null;
    running.current = true;
    setError(null);
    try {
      return await work();
    } catch (err) {
      if (alive.current) {
        setError(err instanceof Refusal ? err.message
          : classifyRegistrationError('', false, collectErrorText(err)) === 'rejected' ? 'Cancelled in your wallet. Nothing was sent.'
            : 'Could not set up that account. Your v1 deposits did not move. Try again.');
      }
      return null;
    } finally {
      running.current = false;
      if (alive.current) setProgress(null);
    }
  }, []);

  /** Opens the account the v1 phrase makes, here, as an account key does. */
  const openV1Key = useCallback(async (expected?: Address): Promise<Address> => {
    setProgress('Opening your account');
    const identity = await v2Key();
    if (expected && !isAddressEqual(expected, identity.address)) throw new Refusal('That is another v1 account. Open the one this migration started from.');
    const isOpen = () => {
      const { identityMode, sessionAddress, keysReady } = latest.current;
      return identityMode === 'key' && keysReady && !!sessionAddress && isAddressEqual(sessionAddress as Address, identity.address);
    };
    if (!isOpen()) await latest.current.signInWithAccountKey(encodeAccountKey(identity));
    for (const until = Date.now() + SESSION_WAIT_MS; !isOpen();) {
      if (!alive.current || Date.now() > until) throw new Refusal('Could not open that account. Try again.');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return identity.address;
  }, [v2Key]);

  /** Posts the registration the v1-made account signed. The connected wallet only pays for it. */
  const register = useCallback(async (owner: Address, payer: Address, chainId: number) => {
    const keystore = getChainConfig(chainId)?.contracts?.keystoreAddress as Address | undefined;
    const client = getPublicClient(config, { chainId });
    if (!keystore || !client) throw new Refusal(`${chainName(chainId)} is not available right now.`);
    setProgress(`Setting up on ${chainName(chainId)}. Confirm in your wallet`);
    await selectChain(chainId);
    const deadline = BigInt(Math.floor(Date.now() / 1000) + SIGNATURE_LIFE_S);
    const session = await latest.current.ensureInitialized();
    // The two hashes are the account's own, the same on every chain.
    const { authDigest, nullifyingKeyHash, account } = session.buildSetAuthPolicyTypedData(toHex(deadline)).message;
    if (!isAddressEqual(account, owner)) throw new Refusal('Your account changed. Nothing was sent. Try again.');
    const signature = await signRegistration({ chainId, keystore, authDigest, nullifyingKeyHash, deadline });
    const tx = {
      account: payer, to: keystore, value: 0n,
      data: encodeFunctionData({ abi: REGISTER_ABI, functionName: 'setAuthPolicyWithSig', args: [owner, authDigest, nullifyingKeyHash, deadline, signature] }),
    };
    beginTx();
    try {
      await client.call(tx).catch(() => { throw new Refusal(`Could not set up that account on ${chainName(chainId)}. Nothing was sent. Try again in a few minutes.`); });
      const plan = await priceWalletTx(client, tx, undefined, chainId);
      if (plan?.costWei && !latest.current.isSmartWallet && !walletTxAffordable({ plan, balanceWei: await client.getBalance({ address: payer }) })) {
        throw new Refusal(`This wallet needs more ${getChainConfig(chainId)?.nativeCurrency.symbol ?? 'gas'} on ${chainName(chainId)} to set up that account. Nothing was sent.`);
      }
      const now = getAccount(config);
      if (!alive.current || !now.address || !isAddressEqual(now.address, payer)) throw new Refusal('Your wallet changed. Nothing was sent. Try again.');
      if (now.chainId !== chainId) throw new Refusal(`Switch your wallet to ${chainName(chainId)} and try again.`);
      const hash = await sendTransaction(config, {
        ...tx, connector: now.connector, chainId,
        ...walletTxFields(plan),
      });
      if (alive.current) setProgress(`Setting up on ${chainName(chainId)}`);
      // Our own wallet's transaction, never a relayed one.
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: 180_000 })
        .catch(() => { throw new Refusal('Not confirmed yet. Check your wallet, then try again.'); });
      if (receipt.status !== 'success') throw new Refusal('That transaction did not go through. Try again.');
      confirmedRegistration(owner, chainId, false);
    } finally {
      endTx();
    }
  }, [beginTx, config, endTx, selectChain, signRegistration]);

  /** The v1-made account, open here and set up on every one of `chainIds`. Null when it is not. */
  const prepareV1Key = useCallback((chainIds: readonly number[]) => run(async (): Promise<ShieldTo | null> => {
    if (!wallet) { ensureConnected(); return null; }
    const owner = await openV1Key();
    for (const chainId of new Set(chainIds)) {
      const status = await latest.current.keystoreStatusForChain(chainId);
      if (status === 'incompatible') throw new Refusal(REGISTRATION_INCOMPATIBLE_MESSAGE);
      if (status === 'unknown') throw new Refusal(REGISTRATION_SYNCING_REFUSAL);
      if (status === 'unregistered') await register(owner, wallet, chainId);
    }
    return { kind: 'v1-key', address: owner };
  }), [ensureConnected, openV1Key, register, run, wallet]);

  /** Someone's account can only be used where it is already set up. Read from the bulk registry. */
  const prepareOther = useCallback((address: Address, chainIds: readonly number[]) => run(async (): Promise<ShieldTo> => {
    // Found out now, not once the withdrawal has landed: an account key shields only to itself.
    if (latest.current.identityMode === 'key') throw new Refusal(`${KEY_SESSION_DEPOSIT_FOR_COPY} Nothing was sent.`);
    setProgress('Checking that account');
    for (const chainId of new Set(chainIds)) {
      const status = await checkRecipientRegistration(chainId, address);
      if (status === 'unregistered') throw new Refusal(`That account is not set up on ${chainName(chainId)}. Its owner has to sign in there once first.`);
      if (status === 'unknown') throw new Refusal('Could not check that account right now. Try again in a moment.');
    }
    return { kind: 'other', address };
  }), [run]);

  const reopenV1Key = useCallback((expected?: Address) => run(() => openV1Key(expected)), [openV1Key, run]);
  const clearError = useCallback(() => setError(null), []);
  return { progress, error, clearError, prepareV1Key, prepareOther, reopenV1Key };
}
