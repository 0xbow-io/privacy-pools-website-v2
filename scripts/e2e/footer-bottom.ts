// Run with PROBE_URL pointed at the local app. No wallet is required.
import type { Locator } from 'playwright';
import assert from 'node:assert/strict';
import { launchChrome } from '../lib/chrome.mjs';

const base = process.env.PROBE_URL || 'http://localhost:8081';
const browser = await launchChrome({ headless: true });
try {
  for (const width of [320, 390, 768, 839, 840, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const routes = [390, 1440].includes(width) ? ['/ecosystem', '/portfolio', '/transactions', '/?action=swap'] : ['/ecosystem'];
    for (const route of routes) {
      await page.goto(base + route, { waitUntil: 'domcontentloaded' });
      const footer = page.locator('[data-testid="site-footer"]:visible').first();
      await footer.waitFor();
      const bounds = await footer.boundingBox();
      assert.ok(bounds && bounds.y >= 900, route + ' footer should start below the viewport');
      assert.equal(Math.round(bounds.width), Math.min(width - 40, 1240));
      await footer.evaluate(element => element.scrollIntoView({ block: 'end', behavior: 'instant' }));
      const atEnd = await footer.boundingBox();
      assert.ok(atEnd && atEnd.y >= 0 && atEnd.y + atEnd.height <= 901, route + ' footer should be reachable by scrolling');
      if (route === '/ecosystem') {
        const center = async (locator: Locator) => {
          const box = await locator.boundingBox();
          assert.ok(box && box.x >= bounds.x - 1 && box.x + box.width <= bounds.x + bounds.width + 1);
          return box.y + box.height / 2;
        };
        const brandY = await center(footer.getByRole('link', { name: '0xbow' }));
        const docsY = await center(footer.getByRole('link', { name: 'Docs' }));
        for (const name of ['GitHub', 'X', 'Telegram']) {
          assert.ok(Math.abs(await center(footer.getByRole('link', { name, exact: true })) - brandY) < 3);
        }
        for (const name of ['White Paper', 'Terms', 'Privacy policy']) {
          assert.ok(Math.abs(await center(footer.getByRole('link', { name })) - docsY) < 3);
        }
        const newsletter = footer.getByRole('button', { name: 'Newsletter' });
        assert.ok(Math.abs(await center(newsletter) - docsY) < 3);
        assert.ok(width < 840 ? docsY > brandY + 30 : Math.abs(docsY - brandY) < 3);
        await newsletter.click();
        await page.getByRole('dialog', { name: 'Stay updated' }).waitFor();
      }
      console.log('PASS', width, route);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
