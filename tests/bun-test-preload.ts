import { mock } from 'bun:test';

// bun test preload (bunfig.toml [test].preload).
//
// The unit suite describes the STAGING world: Sepolia, the whitelisted
// staging pools, the dev ASP. That is exactly what the app was before the
// Prod/Staging switch (config/app-environment.ts), so pinning the build
// default here keeps every existing assertion meaningful. The PROD records are
// asserted explicitly through ENVIRONMENTS.prod (services/__tests__/
// environments.test.ts), and the default-is-prod rule through the pure
// resolver (services/__tests__/app-environment.test.ts).
process.env.EXPO_PUBLIC_APP_ENV ??= 'staging';
// The staging suites cover the whitelisted Ethereum, OP and Base pools, which
// plain staging hides (config/staging-mainnet.ts). Run them as staging-mainnet;
// services/__tests__/staging-mainnet.test.ts checks plain staging in a child.
process.env.EXPO_PUBLIC_STAGING_MAINNET ??= 'true';

// Shared config reads Platform before individual suites can install their mocks.
// Bun cannot parse React Native's Flow syntax. Default to web in any test order.
mock.module('react-native', () => ({
  Platform: {
    OS: 'web',
    select: (options: Record<string, unknown>) => options.web ?? options.default,
  },
}));
