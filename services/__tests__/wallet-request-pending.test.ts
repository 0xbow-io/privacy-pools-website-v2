import { describe, expect, test } from 'bun:test';
import {
  ProviderRpcError,
  ResourceUnavailableRpcError,
  RpcRequestError,
  SwitchChainError,
  UserRejectedRequestError,
  WaitForTransactionReceiptTimeoutError,
} from 'viem';

import { collectErrorText, describeRegistrationError, REGISTRATION_TX_PENDING_MESSAGE } from '@/services/gasless-registration';
import {
  isWalletRequestPending,
  WALLET_REQUEST_PENDING_MESSAGE,
  walletRequestPendingCopy,
} from '@/services/wallet-request-pending';

// MetaMask's refusal while its own popup is still open (QA, Sepolia).
const METAMASK_TEXT = "Request of type 'wallet_requestPermissions' already pending for origin https://privacypools.com. Please wait.";

/** What viem throws from walletClient.switchChain when MetaMask answers -32002. */
const switchChainPending = () => new SwitchChainError(new ProviderRpcError(
  Object.assign(new Error(METAMASK_TEXT), { code: -32002 }),
  { code: -32002, shortMessage: METAMASK_TEXT },
));

/** A public RPC node answering -32002 (busy) to a receipt poll: viem's http transport shape. */
const publicRpcResourceUnavailable = () => new ResourceUnavailableRpcError(new RpcRequestError({
  body: { method: 'eth_getTransactionReceipt', params: ['0x00'] },
  error: { code: -32002, message: 'resource unavailable' },
  url: 'https://rpc.example',
}));

const idle = { broadcast: false, approvalSent: false };

describe('wallet request already pending (-32002)', () => {
  test('viem SwitchChainError wrapping the wallet -32002', () => {
    const err = switchChainPending();
    // The raw text QA saw, so the test is on the real shape.
    expect(err.message).toContain('An error occurred when attempting to switch chain');
    expect(isWalletRequestPending(err)).toBe(true);
    expect(walletRequestPendingCopy(err, idle)).toBe(WALLET_REQUEST_PENDING_MESSAGE);
  });

  test('-32002 under SwitchChainError counts even without the wallet text', () => {
    const err = new SwitchChainError(new ProviderRpcError(new Error('busy'), { code: -32002, shortMessage: 'busy' }));
    expect(isWalletRequestPending(err)).toBe(true);
  });

  test('a public RPC -32002 is not a wallet popup', () => {
    const err = publicRpcResourceUnavailable();
    expect(err.code).toBe(-32002);
    expect(isWalletRequestPending(err)).toBe(false);
    expect(walletRequestPendingCopy(err, idle)).toBeNull();
  });

  test('after broadcast, never the wallet-busy copy, whatever the error says', () => {
    expect(walletRequestPendingCopy(publicRpcResourceUnavailable(), { broadcast: true, approvalSent: false })).toBeNull();
    // Even the wallet's own text: once a hash exists the deposit may land.
    expect(walletRequestPendingCopy(switchChainPending(), { broadcast: true, approvalSent: false })).toBeNull();
  });

  test('a mined approval is still mentioned', () => {
    expect(walletRequestPendingCopy(switchChainPending(), { broadcast: false, approvalSent: true }))
      .toBe(`${WALLET_REQUEST_PENDING_MESSAGE} The approval before it already mined and cost gas.`);
  });

  test('a user rejection or an unrelated failure is not pending', () => {
    expect(isWalletRequestPending(new UserRejectedRequestError(new Error('User rejected the request.')))).toBe(false);
    expect(isWalletRequestPending(new Error('insufficient funds for gas * price + value'))).toBe(false);
    expect(isWalletRequestPending(new Error('already known'))).toBe(false);
    expect(isWalletRequestPending(null)).toBe(false);
  });

  test('registration: pre-send shows the line, a sent tx stays pending', () => {
    const err = switchChainPending();
    const detail = collectErrorText(err);
    expect(describeRegistrationError(err.message, false, 'Sepolia', { detail })).toBe(WALLET_REQUEST_PENDING_MESSAGE);
    expect(describeRegistrationError(err.message, true, 'Sepolia', { detail })).toBe(REGISTRATION_TX_PENDING_MESSAGE);
    // A receipt poll failing on a public RPC -32002 is not the wallet.
    const rpc = publicRpcResourceUnavailable();
    expect(describeRegistrationError(rpc.message, false, 'Sepolia', { detail: collectErrorText(rpc) }))
      .not.toBe(WALLET_REQUEST_PENDING_MESSAGE);
    const timeout = new WaitForTransactionReceiptTimeoutError({ hash: '0x00' });
    expect(describeRegistrationError(timeout.message, true, 'Sepolia', { detail: collectErrorText(timeout) }))
      .toBe(REGISTRATION_TX_PENDING_MESSAGE);
  });

  test('copy rules', () => {
    expect(WALLET_REQUEST_PENDING_MESSAGE).not.toMatch(/[—;]|ppAsset/);
  });
});
