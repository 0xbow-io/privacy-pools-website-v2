import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';

// Each palette has dark, medium and light tones with at least 3:1 contrast between neighbors.
const palettes = [
  ['#5b0b0b', '#e84343', '#fae9da'],
  ['#492109', '#d05e1a', '#f6edb9'],
  ['#362a07', '#9e7b13', '#e3f4a8'],
  ['#2a2f06', '#798711', '#d4f7bd'],
  ['#1c3206', '#508f12', '#caf8c9'],
  ['#0c3306', '#229412', '#c6f8d8'],
  ['#063412', '#129433', '#c1f7e9'],
  ['#063322', '#129262', '#cbf4f9'],
  ['#063131', '#128e8e', '#e0eefb'],
  ['#092f46', '#1986c8', '#e9ebfc'],
  ['#0d256c', '#5479ea', '#eeeafc'],
  ['#201189', '#7d6ded', '#f4e8fc'],
  ['#3e0e6f', '#a35ceb', '#fbe6fc'],
  ['#4d0b57', '#d034e6', '#fce6f4'],
  ['#540a42', '#e529b6', '#fce7ed'],
  ['#590b28', '#e73b7b', '#fce8e6'],
] as const;

/** Local visual cue only: no network, storage, keys, or address verification. */
export function accountIdenticon(address: string) {
  const trimmed = address.trim();
  const canonical = /^0x[0-9a-f]+$/i.test(trimmed) ? trimmed.toLowerCase() : trimmed;
  const bytes = sha256(utf8ToBytes(`privacy-pools:identicon:v1:${canonical}`));
  const colors = palettes[bytes[0] >> 4];
  // Six mirrored pairs surround the four base-colored corners.
  const pairs = [2, 4, 5, 10, 11, 14].map(index => bytes[index] % 3);
  const shadow = bytes[16] % pairs.length;
  const highlight = (shadow + 1 + bytes[17] % (pairs.length - 1)) % pairs.length;
  pairs[shadow] = 0;
  pairs[highlight] = 2;
  const [a, b, c, d, e, f] = pairs;
  const cells = [
    1, a, a, 1,
    b, c, c, b,
    d, e, e, d,
    1, f, f, 1,
  ];
  return { colors, cells };
}
