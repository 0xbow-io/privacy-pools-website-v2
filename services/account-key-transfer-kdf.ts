import { argon2id } from 'hash-wasm/dist/argon2.umd.min.js';
import { TRANSFER_KDF, type TransferKdf } from '@/services/account-key-transfer';

/**
 * Use the standalone Argon2 build. Its WASM stays in the initial bundle so
 * opening a private transfer never triggers a download. The phone
 * build resolves account-key-transfer-kdf.native.ts instead, because Hermes
 * has no WebAssembly.
 */
export const transferKdf: TransferKdf = (password, salt) => argon2id({
  password,
  salt,
  iterations: TRANSFER_KDF.passes,
  parallelism: TRANSFER_KDF.parallelism,
  memorySize: TRANSFER_KDF.memoryKiB,
  hashLength: TRANSFER_KDF.hashLength,
  outputType: 'binary',
});
