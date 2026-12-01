import { expect, test } from 'bun:test';
import { paymentRequestRecipientLabel, requestSignatureChoice } from '../payment-request-disclosure';

test('registered requests disclose their recipient even without a signature', () => {
  expect(paymentRequestRecipientLabel({ recipientAddress: '0x1111111111111111111111111111111111111111' }))
    .toBe('0x1111…1111');
});

test('an unsigned SDK request without an address makes only a link-specific claim', () => {
  expect(paymentRequestRecipientLabel({})).toBe('Not included in link');
});

test('only an explicitly named, disclosed request can prompt its own wallet to sign', () => {
  expect(requestSignatureChoice('0xAB', '0xab', false, 'Shop').shouldSign).toBe(false);
  expect(requestSignatureChoice('0xAB', '0xab', true, '  ').shouldSign).toBe(false);
  expect(requestSignatureChoice('0xAB', '0xab', true, 'Shop').shouldSign).toBe(true);
  for (const wallet of [undefined, '0xcd']) {
    expect(requestSignatureChoice('0xAB', wallet, true, 'Shop')).toEqual({ canSign: false, shouldSign: false });
  }
});
