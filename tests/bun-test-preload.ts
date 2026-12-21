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

// react-native's entry is Flow source bun cannot parse ("Unexpected typeof").
// Four files (swap-flows, swap-deposit-batch, approval-spender and one
// staging-op test) reach it through config/pool-profile.ts and never mocked
// it: they passed only because another file's mock.module leaked process-wide,
// which Bun 1.5.0 no longer does. This is the same web stub 30+ files declare
// themselves; a file's own mock.module still overrides it.
import { mock } from 'bun:test';

mock.module('react-native', () => ({
  Platform: { OS: 'web', select: (o: Record<string, unknown>) => o.web ?? o.default },
}));
