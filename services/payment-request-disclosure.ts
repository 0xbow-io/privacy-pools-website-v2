/** Describe the shared payload, never assume all request formats hide a wallet. */
export function paymentRequestRecipientLabel(request: { recipientAddress?: string }): string {
  const address = request.recipientAddress;
  return address ? `${address.slice(0, 6)}…${address.slice(-4)}` : 'Not included in link';
}

/** A public display name is authenticated by the same wallet whose address appears in the link. */
export function requestSignatureChoice(address: string | undefined, wallet: string | undefined, disclose: boolean, name: string) {
  const canSign = !!wallet && wallet.toLowerCase() === address?.toLowerCase();
  return { canSign, shouldSign: disclose && canSign && name.trim().length > 0 };
}
