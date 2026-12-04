import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { walletConnectMetadata } from '../wc-metadata';

describe('WalletConnect metadata (DEV-414)', () => {
  test('url is the page origin, icon on the same origin', () => {
    expect(walletConnectMetadata('https://v2.privacypools.com')).toEqual({
      name: 'Privacy Pools',
      description: 'Shield your assets. Use them privately.',
      url: 'https://v2.privacypools.com',
      icons: ['https://v2.privacypools.com/og-image-square.png'],
    });
    expect(walletConnectMetadata('https://preview.vercel.app/')?.url).toBe('https://preview.vercel.app');
  });

  test('no browser origin leaves it to the connector', () => {
    expect(walletConnectMetadata(undefined)).toBeUndefined();
    expect(walletConnectMetadata('')).toBeUndefined();
    expect(walletConnectMetadata('null')).toBeUndefined();
  });

  test('the icon file ships in public/', () => {
    expect(() => readFileSync('public/og-image-square.png')).not.toThrow();
  });

  test('the web connector passes it', () => {
    const src = readFileSync('config/wagmi.web.ts', 'utf8');
    expect(src).toContain('walletConnectMetadata(typeof window === \'undefined\' ? undefined : window.location.origin)');
    expect(src).toContain('metadata: wcMetadata');
  });
});
