import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { resolver } = require('../../metro.config.js');
const entry = require.resolve('@mysten/dapp-kit');
const keypair = '@mysten/sui/keypairs/ed25519';

function resolve(originModulePath: string, platform: string) {
  return resolver.resolveRequest({
    originModulePath,
    resolveRequest: () => ({ type: 'empty' }),
  }, keypair, platform);
}

test('only the web dapp-kit entry skips the development keypair', () => {
  expect(resolve(entry, 'web').filePath).toBe(path.resolve(__dirname, '../../metro-shims/sui-burner.web.js'));
  expect(resolve(entry, 'ios').type).toBe('empty');
  expect(resolve(entry, 'android').type).toBe('empty');
  expect(resolve(__filename, 'web').type).toBe('empty');
});

test('review the shim if dapp-kit starts using keypairs outside its opt-in burner', () => {
  const source = readFileSync(entry, 'utf8');
  // One import and one construction. A new caller must keep the real module.
  expect(source.match(/\bEd25519Keypair\b/g)).toHaveLength(2);
  const burner = source.match(/^function registerUnsafeBurnerWallet\([\s\S]*?^}/m)?.[0];
  expect(burner).toContain('new Ed25519Keypair()');
  expect(source).toMatch(/enableUnsafeBurner\s*=\s*false/);
});
