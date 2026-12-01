import { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { gcm } from '@noble/ciphers/aes.js';
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { loadStoredAccountExport, useSdkContext } from '@/components/sdk-provider';
import { ACTIVE_APP_ENVIRONMENT } from '@/config/app-environment';
import { ActivePoolSelection } from '@/config/pool-profile';
import { supportedChainIds } from '@/config/chains';

/** A display-only receipt in the same tab as the owner's validated note export. */
export function useTabSummary<T>(owner: string | null | undefined, scope: string, settled: T | null) {
  const { syncedHoldings, identityMode, sessionAddress } = useSdkContext();
  const secret = useMemo(() => {
    if (Platform.OS !== 'web' || !owner || (sessionAddress && owner.toLowerCase() !== sessionAddress.toLowerCase())) return null;
    for (const chain of supportedChainIds) {
      const note = loadStoredAccountExport(owner, chain)?.notes.find(n => n.isOwned !== false
        && typeof n.noteSecret === 'string' && /^0x[0-9a-f]{64}$/i.test(n.noteSecret) && BigInt(n.noteSecret) !== 0n);
      if (note) return note.noteSecret as string;
    }
    return null;
    // Discovery can restore an export after mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, sessionAddress, syncedHoldings]);
  const vault = useMemo(() => {
    if (!secret || !owner) return null;
    const context = [ACTIVE_APP_ENVIRONMENT, ActivePoolSelection?.poolVault, identityMode, owner.toLowerCase(), scope].join(':');
    const key = hkdf(sha256, hexToBytes(secret.slice(2)), utf8ToBytes('ppv2-tab-summary-v1'), utf8ToBytes(context), 32);
    return { key, slot: 'ppv2_summary_' + bytesToHex(sha256(key)) };
  }, [secret, owner, scope, identityMode]);
  const saved = useMemo(() => {
    if (!vault) return null;
    try {
      const raw = sessionStorage.getItem(vault.slot);
      if (!raw) return null;
      const bytes = hexToBytes(raw);
      return JSON.parse(new TextDecoder().decode(gcm(vault.key, bytes.subarray(0, 12)).decrypt(bytes.subarray(12)))) as T;
    } catch { return null; }
  }, [vault]);
  const payload = settled === null ? null : JSON.stringify(settled);
  const [last, setLast] = useState({ vault, payload, value: settled ?? saved });
  if (last.vault !== vault || (payload !== null && payload !== last.payload)) {
    setLast({ vault, payload, value: settled ?? saved });
  }
  useEffect(() => {
    if (!vault || payload === null) return;
    try {
      const nonce = randomBytes(12);
      const sealed = gcm(vault.key, nonce).encrypt(utf8ToBytes(payload));
      sessionStorage.setItem(vault.slot, bytesToHex(nonce) + bytesToHex(sealed));
    } catch { /* Storage is optional. */ }
  }, [vault, payload]);
  return vault && last.vault === vault ? last.value : saved;
}
