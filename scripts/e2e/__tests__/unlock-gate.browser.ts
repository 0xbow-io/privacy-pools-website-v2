// Local browser regression; no RPC, wallet key, application server or spending.
import { expect } from 'bun:test';
import { confirmConsolidation } from '../consolidation-confirm';
import { relayerRateLimitedMessage } from '../../../services/transfer-outcome';
import { launchChrome } from '../../lib/chrome.mjs';
import { installUnlockGateHandler, unlockIfPrompted, waitForUnlockedLink } from '../unlock-gate';
import { clickWhenReady, registerSepoliaFixture, fillRecipient, registerKeystoreIfPrompted, waitForSettledTransfer, waitForShieldedBalance } from '../lib';

const browser = await launchChrome({ headless: true });
try {
  for (const confirmed of [false, true]) {
    const receipt = await browser.newPage();
    await receipt.setContent('<p data-testid="transfer-settled" hidden>Sent</p><p id="state">Transfer pending</p>');
    await receipt.evaluate((ok) => setTimeout(() => {
      if (ok) document.querySelector('p')!.hidden = false;
      else document.querySelector('#state')!.textContent = 'Transfer outcome unknown';
    }, 100), confirmed);
    expect(await waitForSettledTransfer(receipt)).toBe(confirmed);
    await receipt.close();
  }
  for (const refusals of [1, 3]) {
    const review = await browser.newPage();
    await review.setContent(`<p data-testid="transfer-settled" hidden>Sent</p><button id="confirm">Confirm Transfer</button><div id="toasts"></div>`);
    await review.evaluate(({ message, refusals }) => {
      let presses = 0;
      const refuse = () => setTimeout(() => { document.querySelector('#toasts')!.innerHTML = `<div role="alert">${message}</div>`; }, 50);
      document.querySelector('#confirm')!.addEventListener('click', () => {
        presses += 1;
        document.querySelector('#toasts')!.innerHTML = '';
        (document.body as HTMLElement).dataset.presses = String(presses);
        if (presses < refusals) refuse();
        else setTimeout(() => { (document.querySelector('[data-testid="transfer-settled"]') as HTMLElement).hidden = false; }, 50);
      });
      refuse();
    }, { message: relayerRateLimitedMessage('transfer'), refusals });
    expect(await waitForSettledTransfer(review, { retryAfterMs: 50 })).toBe(refusals <= 2);
    expect(await review.evaluate(() => Number((document.body as HTMLElement).dataset.presses ?? 0))).toBe(Math.min(refusals, 2));
    await review.close();
  }
  for (const passkey of [false, true]) {
    const page = await browser.newPage();
    await page.setContent(`<button id="header" onclick="this.dataset.clicked='yes'">Sign in</button><button id="pill" onclick="this.textContent='Token picker opened'">Choose token</button>`);
    // The initial signIn check happens before the asynchronously raised gate.
    expect(await unlockIfPrompted(page)).toBe(false);
    await page.evaluate((usePasskey) => {
      const overlay = document.createElement('div');
      overlay.id = 'overlay';
      overlay.style.cssText = 'position:fixed;inset:0;background:#888;z-index:10';
      overlay.innerHTML = `<h2>${usePasskey ? 'Unlock with passkey' : 'Unlock your account'}</h2>${usePasskey ? '<button id="wallet">Use wallet signature instead</button>' : ''}<button id="sign">Sign in</button>`;
      document.body.append(overlay);
      if (usePasskey) overlay.querySelector('#wallet')!.addEventListener('click', () => {
        overlay.querySelector('h2')!.textContent = 'Unlock your account';
      });
      overlay.querySelector('#sign')!.addEventListener('click', () => setTimeout(() => overlay.remove(), 50));
    }, passkey);
    // Reproduce the original interception before installing the recovery handler.
    await expect(page.locator('#pill').click({ timeout: 300 })).rejects.toThrow('Timeout');
    await installUnlockGateHandler(page);
    await page.locator('#pill').click({ timeout: 10_000 });
    expect(await page.locator('#pill').innerText()).toBe('Token picker opened');
    expect(await page.locator('#header').getAttribute('data-clicked')).toBeNull();
    console.log(`PASS delayed ${passkey ? 'passkey' : 'wallet'} gate: real pointer click reached token picker`);
    await page.close();
  }
  for (const owner of ['Send', 'Withdraw'] as const) {
    const page = await browser.newPage();
    const key = owner.toLowerCase();
    await page.setContent(`
      <section data-testid="hub-page-${key}" aria-hidden="true" style="display:none">
        <input id="hidden" data-testid="${key}-recipient-input" placeholder="recipient address">
      </section>
      <section data-testid="hub-page-${key}">
        <input id="active" data-testid="${key}-recipient-input" placeholder="Recipient 0x address">
      </section>`);
    expect(await fillRecipient(page, '0x1234', owner)).toBe(true);
    expect(await page.locator('#active').evaluate(el => (el as HTMLInputElement).value)).toBe('0x1234');
    expect(await page.locator('#hidden').evaluate(el => (el as HTMLInputElement).value)).toBe('');
    console.log(`PASS ${owner} recipient uses stable ID in active page, ignoring hidden sibling and placeholder copy`);
    await page.close();
  }
  const polling = await browser.newPage();
  await polling.setContent('<div id="result">Creating request</div>');
  await installUnlockGateHandler(polling);
  await polling.evaluate(() => {
    setTimeout(() => {
      const overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0';
      overlay.innerHTML = '<h2>Unlock your account</h2><button>Sign in</button>';
      document.body.append(overlay);
      overlay.querySelector('button')!.onclick = () => {
        overlay.remove();
        document.querySelector('#result')!.textContent = 'Copy this http://localhost/pay#test-link';
      };
    }, 100);
  });
  expect(await waitForUnlockedLink(polling, '/pay#', 10_000)).toBe('http://localhost/pay#test-link');
  console.log('PASS read-only link polling clears a late gate and reads a text-only link');
  await polling.close();
  const balance = await browser.newPage();
  await balance.setContent('<button aria-label="Sync balances" onclick="this.dataset.clicked=\'yes\'">Sync</button><section data-testid="hub-page-withdraw"><span id="balance">Loading shielded balance…</span></section>');
  await balance.evaluate(() => {
    setTimeout(() => { document.querySelector('#balance')!.textContent = 'Shielded balance\n1,234.56 USDC'; }, 100);
  });
  expect(await waitForShieldedBalance(balance, 0.1)).toBe(1234.56);
  expect(await balance.locator('button[aria-label="Sync balances"]').getAttribute('data-clicked')).toBeNull();
  console.log('PASS scheduled balance resolves without repeated global Sync presses');
  await balance.close();
  const cta = await browser.newPage();
  await cta.setContent('<button disabled onclick="this.dataset.clicks=String(Number(this.dataset.clicks || 0)+1)">Create request</button>');
  await cta.evaluate(() => { setTimeout(() => { document.querySelector('button')!.disabled = false; }, 100); });
  expect(await clickWhenReady(cta, 'Create request', 5000)).toBe(true);
  expect(await cta.locator('button').getAttribute('data-clicks')).toBe('1');
  console.log('PASS delayed request CTA is clicked exactly once after enabling');
  await cta.close();
  const registration = await browser.newPage();
  await registration.setContent('<button onclick="document.body.dataset.cardClicked=1">Register</button><h2>Register before you exit</h2><button data-testid="keystore-register-primary" onclick="document.body.innerHTML=\'Exit Successful\'">Register</button>');
  expect(await registerKeystoreIfPrompted(registration, 5000)).toBe(true);
  expect(await registration.locator('body').innerText()).toBe('Exit Successful');
  expect(await registration.locator('body').getAttribute('data-card-clicked')).toBeNull();
  console.log('PASS fresh-wallet exit accepts registration and resumes');
  await registration.close();
  for (const action of ['register', 'finish', 'registered', 'open-modal', 'expanded', 'late-modal']) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const expanded = ['open-modal', 'expanded'].includes(action);
    const control = action === 'registered' ? '<span>Registered</span>'
      : `<button data-testid="registration-${expanded ? 'finish' : action}-11155111" onclick="overlay.hidden=false">${action}</button>`;
    await context.route('http://localhost:8081/**', (route) => route.fulfill({ contentType: 'text/html', body: `
      <div data-testid="my-privacy-pools-card">Balances</div>
      ${action === 'open-modal' ? '<button>Sync balances</button>' : ''}
      <section data-testid="registration-status-card">
        <button data-testid="registration-status-toggle" onclick="row.hidden=!row.hidden;this.dataset.clicked=1">Chain registration</button>
        <div ${expanded ? '' : 'hidden'} id="row" data-testid="registration-row-11155111">${control}</div>
      </section>
      <div id="overlay" ${['open-modal', 'late-modal'].includes(action) ? '' : 'hidden'} style="position:fixed;inset:0;background:white"><button ${action === 'late-modal' ? 'hidden' : ''} data-testid="keystore-register-primary"
        onclick="row.innerHTML='<span>Registered</span>';overlay.hidden=true;document.body.dataset.confirmed='yes'">Finish setup</button></div>
      ${action === 'late-modal' ? '<script>setTimeout(() => { row.hidden=false; overlay.querySelector("button").hidden=false; }, 500)</script>' : ''}` }));
    await page.goto('http://localhost:8081/?panel=balances');
    await registerSepoliaFixture(page);
    if (expanded || action === 'late-modal') expect(await page.getByTestId('registration-status-toggle').getAttribute('data-clicked')).toBeNull();
    expect(await page.locator('body').getAttribute('data-confirmed')).toBe(action === 'registered' ? null : 'yes');
    await context.close();
  }
  console.log('PASS Sepolia fixtures register, finish partial setup, or reuse a registered account');
  for (const pending of ['Check your wallet…', 'Reconnecting…']) {
    const page = await browser.newPage();
    await page.setContent(`<button id="header" onclick="this.dataset.clicked='yes'">Sign in</button><div id="overlay" style="position:fixed;inset:0"><h2>Unlock your account</h2><button disabled>${pending}</button></div>`);
    await page.evaluate(() => { setTimeout(() => document.querySelector('#overlay')!.remove(), 1500); });
    expect(await unlockIfPrompted(page, 5000)).toBe(true);
    expect(await page.locator('#header').getAttribute('data-clicked')).toBeNull();
    console.log(`PASS pending ${pending} completes without a sign-in control or header click`);
    await page.close();
  }
  const delayed = await browser.newPage();
  await delayed.setContent('<div id="overlay" style="position:fixed;inset:0"><h2>Unlock your account</h2><button disabled>Sign in</button></div>');
  await delayed.evaluate(() => {
    const button = document.querySelector('button')!;
    button.onclick = () => { document.body.dataset.clicks = String(Number(document.body.dataset.clicks || 0) + 1); setTimeout(() => document.querySelector('#overlay')!.remove(), 500); };
    setTimeout(() => { button.disabled = false; }, 300);
  });
  expect(await unlockIfPrompted(delayed, 5000)).toBe(true);
  expect(await delayed.locator('body').getAttribute('data-clicks')).toBe('1');
  console.log('PASS delayed sign-in becomes enabled and is clicked only once');
  await delayed.close();
  for (const outcome of ['success', 'quote-fetch', 'unknown', 'fee-loop']) {
    const consolidation = await browser.newPage();
    await consolidation.setContent('<div id="stage"></div>');
    await consolidation.evaluate((mode) => {
      let clicks = 0;
      const root = document.querySelector('#stage')!;
      const review = () => {
        root.innerHTML = '<div data-testid="consolidation-confirmation"><button data-testid="consolidation-confirm">Consolidate notes</button><button id="back">Back</button></div>';
        document.querySelector('#back')!.addEventListener('click', () => {
          root.innerHTML = '<div data-testid="consolidation-select"><button data-testid="consolidation-review">Review</button></div>';
          document.querySelector('button')!.addEventListener('click', review);
        });
        document.querySelector('[data-testid="consolidation-confirm"]')!.addEventListener('click', () => {
          document.body.dataset.clicks = String(++clicks);
          if (mode === 'unknown') root.innerHTML = 'Consolidation outcome unknown';
          else if ((mode === 'success' || mode === 'quote-fetch') && clicks > 1) root.innerHTML = 'Consolidation complete';
          else {
            const error = document.createElement('p');
            error.textContent = mode === 'quote-fetch' ? 'Could not reach the relayer to price this transfer, so nothing was sent and your balance is unchanged. Try again in a moment.' : 'Transfer failed: The relayer fee increased. Review the updated quote before trying again. Nothing was sent.';
            root.append(error);
          }
        });
      };
      review();
    }, outcome);
    const terminal = await confirmConsolidation(consolidation);
    expect(await consolidation.locator('body').getAttribute('data-clicks')).toBe((outcome === 'success' || outcome === 'quote-fetch') ? '2' : outcome === 'unknown' ? '1' : '3');
    expect(terminal).toContain((outcome === 'success' || outcome === 'quote-fetch') ? 'Consolidation complete' : outcome === 'unknown' ? 'outcome unknown' : 'Nothing was sent');
    console.log(`PASS consolidation ${outcome}: retry is bounded and unknown outcomes are never retried`);
    await consolidation.close();
  }
  const page = await browser.newPage();
  await page.setContent('<div style="position:fixed;inset:0"><h2>Unlock your account</h2><button>Sign in</button></div>');
  await expect(unlockIfPrompted(page, 100)).rejects.toThrow('did not finish');
  console.log('PASS a stuck unlock fails explicitly');
} finally {
  await browser.close();
}
