import { describe, expect, test } from 'bun:test';
import { ProviderRpcError, ResourceUnavailableRpcError, SwitchChainError, UserRejectedRequestError } from 'viem';

import { collectErrorText, describeRegistrationError } from '@/services/gasless-registration';
import { isWalletRequestPending, WALLET_REQUEST_PENDING_MESSAGE } from '@/services/wallet-request-pending';

// MetaMask's refusal while its own popup is still open (QA, Sepolia).
const METAMASK_PENDING = {
  code: -32002,
  message: "Request of type 'wallet_requestPermissions' already pending for origin https://privacypools.com. Please wait.",
};

describe('wallet request already pending (-32002)', () => {
  test('viem SwitchChainError wrapping the wallet -32002', () => {
    const err = new SwitchChainError(new ProviderRpcError(METAMASK_PENDING as unknown as Error, {
      code: -32002,
      shortMessage: METAMASK_PENDING.message,
    }));
    // The raw text QA saw, so the test is on the real shape.
    expect(err.message).toContain('An error occurred when attempting to switch chain');
    expect(err.message).toContain('already pending');
    expect(isWalletRequestPending(err)).toBe(true);
  });

  test('viem ResourceUnavailableRpcError (the request path) with no wallet text', () => {
    const err = new ResourceUnavailableRpcError(new Error('busy'));
    expect(err.code).toBe(-32002);
    expect(isWalletRequestPending(err)).toBe(true);
  });

  test('a user rejection or an unrelated failure is not pending', () => {
    expect(isWalletRequestPending(new UserRejectedRequestError(new Error('User rejected the request.')))).toBe(false);
    expect(isWalletRequestPending(new Error('insufficient funds for gas * price + value'))).toBe(false);
    expect(isWalletRequestPending(null)).toBe(false);
  });

  test('registration shows the one line, not "could not send the transaction"', () => {
    const err = new SwitchChainError(new ResourceUnavailableRpcError(new Error(METAMASK_PENDING.message)));
    expect(describeRegistrationError(err.message, false, 'Sepolia', { detail: collectErrorText(err) }))
      .toBe(WALLET_REQUEST_PENDING_MESSAGE);
    // A tx already sent stays "pending tx", whatever else the chain says.
    expect(describeRegistrationError(err.message, true, 'Sepolia', { detail: collectErrorText(err) }))
      .not.toBe(WALLET_REQUEST_PENDING_MESSAGE);
  });

  test('copy rules', () => {
    expect(WALLET_REQUEST_PENDING_MESSAGE).not.toMatch(/[—;]|ppAsset/);
  });
});
