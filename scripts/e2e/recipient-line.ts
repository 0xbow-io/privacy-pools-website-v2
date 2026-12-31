/**
 * Matches the receipt's whole "Recipient: 0x1234…abcd" line. CopyableAddress
 * puts word joiners round the ellipsis, and a no-break space before its copy
 * button, which Playwright leaves in the text a pattern is tested against.
 */
export function recipientLine(address: string): RegExp {
  return new RegExp(`^Recipient: ${address.slice(0, 6)}\\u2060?…\\u2060?${address.slice(-4)}\\s*$`, 'i');
}
