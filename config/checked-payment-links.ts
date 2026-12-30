// Checksummed payment links (markers 0x05 and 0x06, see
// services/payment-request-codec.ts). This build reads them either way; the
// flag decides whether new unsigned links are written in that form.
//
// OFF by default. Turn it on only after the SDK's decodePaymentRequestLink
// reads the new markers and website builds without the reader are out of use.
// Until then, a payer on either one cannot open the link.
//
// Read through a STATIC `process.env.EXPO_PUBLIC_*` member: Expo only inlines
// static member access at build time.
export const CHECKED_PAYMENT_LINKS_ENABLED: boolean =
  process.env.EXPO_PUBLIC_CHECKED_PAYMENT_LINKS?.toLowerCase() === 'true';
