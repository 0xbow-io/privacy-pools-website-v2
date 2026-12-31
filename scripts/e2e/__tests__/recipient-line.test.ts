import { expect, test } from 'bun:test';
import { recipientLine } from '../recipient-line';

const ADDRESS = '0x84D2969cA8f503a8BD59cA464bD438160B057DF9';

test('matches the line as the receipt renders it, in either case', () => {
  // CopyableAddress: word joiners round the ellipsis, a no-break space before the copy button.
  expect('Recipient: 0x84d2\u2060…\u20607df9\u00a0').toMatch(recipientLine(ADDRESS));
  expect('Recipient: 0x84D2…7DF9').toMatch(recipientLine(ADDRESS));
});

test('rejects another recipient, or more text on the line', () => {
  for (const line of ['Recipient: 0x84d2\u2060…\u20607df8\u00a0', 'Recipient: 0x84d3…7df9', 'To Recipient: 0x84d2…7df9', 'Recipient: 0x84d2…7df9 and more']) {
    expect(line).not.toMatch(recipientLine(ADDRESS));
  }
});
