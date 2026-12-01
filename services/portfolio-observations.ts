import { gcm } from '@noble/ciphers/aes.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes, randomBytes } from '@noble/hashes/utils.js';
import type { TvlPoint } from './pool-tvl-history';

export const OBSERVATION_DAY = 86_400_000;

/** Separate keys for storage names and authenticated values. No identity or date in key names. */
export function observationVault(secret: string, owner: string, environment: string) {
  const material = hkdf(sha256, hexToBytes(secret.replace(/^0x/i, '')), utf8ToBytes('ppv2:portfolio-observations:v1'),
    utf8ToBytes(environment + ':' + owner.toLowerCase()), 64);
  const prefix = 'ppv2_observation_' + bytesToHex(sha256(material.subarray(32))) + '_';
  const slot = (time: number) => prefix + bytesToHex(hkdf(sha256, material.subarray(32), undefined, utf8ToBytes(String(Math.floor(time / OBSERVATION_DAY))), 16));
  return {
    prefix, slot,
    seal(point: TvlPoint) {
      const data = new DataView(new ArrayBuffer(16));
      data.setFloat64(0, point.time);
      data.setFloat64(8, point.value);
      const nonce = randomBytes(12);
      const sealed = gcm(material.subarray(0, 32), nonce, utf8ToBytes(slot(point.time))).encrypt(new Uint8Array(data.buffer));
      return bytesToHex(nonce) + bytesToHex(sealed);
    },
    open(name: string, record: string): TvlPoint | null {
      if (!name.startsWith(prefix) || record.length !== 88) return null;
      try {
        const bytes = hexToBytes(record);
        const clear = gcm(material.subarray(0, 32), bytes.subarray(0, 12), utf8ToBytes(name)).decrypt(bytes.subarray(12));
        const data = new DataView(clear.buffer, clear.byteOffset, clear.byteLength);
        const time = data.getFloat64(0), value = data.getFloat64(8);
        return Number.isSafeInteger(time) && time > 0 && Number.isFinite(value) && value >= 0 && slot(time) === name ? { time, value } : null;
      } catch { return null; }
    },
  };
}
