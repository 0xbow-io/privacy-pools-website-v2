// PROBE_URL=http://localhost:8081 node scripts/e2e/shield-for-connect.mjs
// Start the app with EXPO_PUBLIC_YIELD_ENABLED=true: without it Shield is disabled.
// Shield for someone else, from connecting the wallet to the card being ready:
// the wallet must never be asked for a signature. A disposable wallet fixture:
// no keys, and nothing is submitted.
import assert from 'node:assert/strict';
import { launchChrome } from '../lib/chrome.mjs';
import { installLandingWallet } from './fixtures/landing-wallet.mjs';

const BASE = process.env.PROBE_URL ?? 'http://localhost:8081';
const RECIPIENT = process.env.PROBE_RECIPIENT; // a registered address, optional
const SHOTS = process.env.PROBE_SHOTS;

const browser = await launchChrome({ headless: true });
let failed = 0;
const check = async (name, run) => {
  try { await run(); console.log(`PASS ${name}`); } catch (error) { failed += 1; console.log(`FAIL ${name}: ${error.message.split('\n')[0]}`); }
};
try {
  for (const width of [1440, 390]) {
    const open = async () => {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      await installLandingWallet(page);
      await page.goto(`${BASE}/?action=shield`);
      await page.getByTestId('hub-shield-recipient-toggle').first().waitFor({ state: 'visible', timeout: 120_000 });
      return { page, close: () => context.close() };
    };
    const connect = async (page) => {
      const pick = page.getByText('Landing Test Wallet', { exact: true }).filter({ visible: true }).last();
      await page.getByTestId('hub-cta-shield').first().click();
      await pick.click({ timeout: 20_000 });
      await page.waitForTimeout(8_000);
    };
    const signRequests = (page) => page.evaluate(() => window.landingSignRequests);
    const shot = (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}-${width}.png` });
    const signIn = (page) => page.getByText('Unlock your account', { exact: true });
    const input = (page) => page.getByTestId('hub-shield-recipient-input').first();

    await check(`${width}: recipient open, then connect: no signature, still on Shield`, async () => {
      const { page, close } = await open();
      await page.getByTestId('hub-shield-recipient-toggle').first().click();
      await input(page).waitFor({ state: 'visible' });
      if (RECIPIENT) await input(page).fill(RECIPIENT);
      await page.waitForTimeout(1_500);
      await connect(page);
      await shot(page, 'intent');
      assert.deepEqual(await signRequests(page), []);
      assert.equal(await signIn(page).count(), 0, 'sign-in dialog opened');
      assert.ok(await input(page).isVisible(), 'recipient field is gone');
      if (RECIPIENT) {
        assert.equal(await input(page).inputValue(), RECIPIENT);
        await page.getByText(/^No sign-in needed/).first().waitFor({ state: 'visible', timeout: 30_000 });
        await shot(page, 'intent');
      }
      assert.equal(new URL(page.url()).searchParams.get('panel'), null, 'moved to balances');
      await close();
    });

    await check(`${width}: plain connect asks to sign in, and the dialog leads to the card`, async () => {
      const { page, close } = await open();
      await connect(page);
      await shot(page, 'plain');
      assert.ok(await signIn(page).isVisible(), 'sign-in dialog did not open');
      await page.getByTestId('seed-derivation-shield-for').click({ timeout: 5_000 });
      await input(page).waitFor({ state: 'visible', timeout: 5_000 });
      await signIn(page).waitFor({ state: 'hidden', timeout: 5_000 });
      await page.waitForTimeout(1_000);
      await shot(page, 'after-link');
      await close();
    });
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
