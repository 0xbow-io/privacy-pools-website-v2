import { describe, expect, test } from 'bun:test';
import { transactionParty, transactionPrivacyRoute } from '@/services/my-pools-display';

const PAYEE = '0x383f077850c9b750d8733a8dfbfa454bbd4dcb77';
const withdrawal = (extra: Record<string, unknown> = {}) => ({ type: 'Withdrawal', chainId: 1, fullAddress: PAYEE, ...extra }) as Parameters<typeof transactionParty>[0];

describe('transactionParty for a withdrawal in All', () => {
  test('names the payee the feed gives, and says Not listed without one', () => {
    expect(transactionParty(withdrawal(), null, null, 'all')).toEqual({ label: 'Sent to', value: PAYEE, address: PAYEE });
    expect(transactionParty(withdrawal({ fullAddress: '' }), null, null, 'all')).toEqual({ label: 'Sent to', value: 'Not listed', address: undefined });
  });

  test('names the chain a bridge paid on', () => {
    const names = (chainId: number) => ({ 8453: 'Base' } as Record<number, string>)[chainId];
    expect(transactionParty(withdrawal({ payeeChainId: 8453 }), null, null, 'all', null, false, names)?.label).toBe('Sent to on Base');
    expect(transactionParty(withdrawal({ payeeChainId: 10 }), null, null, 'all', null, false, names)?.label).toBe('Sent to on chain 10');
    expect(transactionParty(withdrawal({ payeeChainId: 1 }), null, null, 'all', null, false, names)?.label).toBe('Sent to');
  });

  test('keeps Mine on a recorded or locally rebuilt payee', () => {
    expect(transactionParty(withdrawal(), null, null, 'mine')?.value).toBe('Address unknown');
    expect(transactionParty(withdrawal({ recordedRecipient: true }), null, null, 'mine')?.value).toBe(PAYEE);
  });

  test('never names a transfer recipient in All', () => {
    expect(transactionParty({ type: 'Transfer', chainId: 1, fullAddress: PAYEE } as Parameters<typeof transactionParty>[0], null, null, 'all'))
      .toEqual({ label: 'Recipient', value: 'Private', address: undefined });
  });
});

test('only a deposit by the v1 move contract, on its own chain, reads Private → Private', () => {
  const route = (extra: Record<string, unknown>) =>
    transactionPrivacyRoute({ type: 'Deposit', chainId: 1, fullAddress: '0x289dd0dda2caa7401e481bdd5924e59914bbf767', ...extra } as Parameters<typeof transactionPrivacyRoute>[0]);
  expect(route({})).toBe('Private → Private');
  expect(route({ fullAddress: PAYEE })).toBe('Public → Private');
  expect(route({ chainId: 10 })).toBe('Public → Private');
  expect(route({ type: 'Withdrawal' })).toBe('Private → Public');
});
