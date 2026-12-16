import { describe, expect, test } from 'bun:test';

import {
  decodePaymentRequestPayloadFromUrl,
  PaymentLinkDamagedError,
  type PaymentRequestPayloadV3,
} from '@/services/payment-request-codec';

// Shared with the SDK, which tests the same file byte for byte: the format and
// the vectors' sha256 are in its plans/payment-link-checksum-format.md.
import vectors from './__fixtures__/payment-link-checksum-vectors.json';

/** The SDK's error code for each refusal; the website reports it as the error's reason. */
const REASON = { checksum_mismatch: 'checksum', tag_mismatch: 'tag' } as const;

function decodeReason(base64url: string): PaymentLinkDamagedError['reason'] | null {
  try {
    decodePaymentRequestPayloadFromUrl(base64url);
  } catch (error) {
    if (error instanceof PaymentLinkDamagedError) return error.reason;
    throw error;
  }
  return null;
}

function publicFields(decoded: PaymentRequestPayloadV3) {
  const { kind: _kind, version: _version, createdAt: _createdAt, ...fields } = decoded;
  return fields;
}

describe('checked payment links, over the shared vectors', () => {
  for (const vector of vectors.cases) {
    test(`${vector.name}: the checked and the unchecked link decode to the same request`, () => {
      expect(vector.checked.marker).toBe(vector.request.expiresAt ? '0x06' : '0x05');
      expect(vector.unchecked.marker).toBe(vector.request.expiresAt ? '0x04' : '0x03');
      const checked = decodePaymentRequestPayloadFromUrl(vector.checked.base64url) as PaymentRequestPayloadV3;
      const unchecked = decodePaymentRequestPayloadFromUrl(vector.unchecked.base64url) as PaymentRequestPayloadV3;
      expect(publicFields(checked)).toEqual(vector.request as never);
      expect(publicFields(unchecked)).toEqual(vector.request as never);
    });

    test(`${vector.name}: the checked link is the unchecked one under the new marker, plus the checksum`, () => {
      const unchecked = vector.unchecked.hex.slice(4);
      expect(vector.checked.hex).toBe(`${vector.checked.marker}${unchecked}${vector.checked.checksum.slice(2)}`);
      expect(Buffer.from(vector.checked.base64url, 'base64url').toString('hex')).toBe(vector.checked.hex.slice(2));
    });
  }

  for (const vector of vectors.refused) {
    test(`${vector.name} is refused as damaged (${vector.error})`, () => {
      expect(decodeReason(vector.base64url)).toBe(REASON[vector.error as keyof typeof REASON]);
    });
  }

  // What 0x03 and 0x04 cannot catch, and the reason for 0x05 and 0x06.
  for (const vector of vectors.acceptedUnchecked) {
    test(`${vector.name} still decodes, to the changed key`, () => {
      const decoded = decodePaymentRequestPayloadFromUrl(vector.base64url) as PaymentRequestPayloadV3;
      expect(decoded.paymentPubKey).toBe(vector.paymentPubKey as never);
    });
  }
});
