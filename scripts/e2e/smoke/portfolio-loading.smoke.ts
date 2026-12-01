// @ts-nocheck - drives a real browser with real playwright types.
//
// Portfolio while its inputs are still on the way: a figure that is not known
// yet is a shimmer, never "$0.00", never "0 USDC" and never a spinner, and the
// real figures replace it once the inputs land.
//
// The inputs are held at the network: note discovery, token prices, the share-rate reads
// (ERC-4626 convertToAssets), and the ASP's rate history and vault metrics.
// Holding them keeps the page in the state a slow RPC or ASP leaves it in, which
// on a fast machine otherwise lasts a few milliseconds.
//
// Prod world, read-only wallet (./harness.ts): nothing is ever sent. The wallet
// is new, so the real figures are zeros: what this proves is the loading state
// and that it ends, not a yield figure (that needs a funded yield position).
import { check, connect, finish, hold, isShareRateRead, launch, open, sleep, unlockWithWallet } from './harness.ts';

const ZERO_USD = /\$0\.00\b/;
const ZERO_COIN = /(^|\s)0(?:\.0+)?\s(USDC|USDT|ETH|BNB)\b/;
const isPortfolioInput = (url: string, body: string) =>
  /note-events|event-snapshot|token-prices|rate-history|vault-metrics/.test(url)
  || body.includes('eth_getLogs') || isShareRateRead(url, body);

const s = await launch('portfolio-loading');
const { page } = s;
// On a failed CI run, report only public feed names and chain IDs. A summary
// of "Unavailable" alone cannot distinguish missing history from discovery.
const publicReads = new Map<string, string>();
const failedPosts = new Set<string>();
function failedPost(request, status) {
  if (request.method() === 'POST') failedPosts.add(new URL(request.url()).hostname + ' ' + status);
}
function readKey(raw: string) {
  const { pathname, searchParams } = new URL(raw);
  if (pathname.endsWith('/global/public/events') && searchParams.get('page') === '1') return 'history/' + searchParams.get('chainId');
  const snapshot = pathname.match(/\/(\d+)\/public\/event-snapshot\/payload$/);
  if (snapshot && searchParams.get('include')?.split(',').includes('notes')) return 'notes/' + snapshot[1];
}
page.on('response', response => {
  const key = readKey(response.url());
  if (key) publicReads.set(key, String(response.status()));
  if (response.status() >= 400) failedPost(response.request(), response.status());
});
page.on('requestfailed', request => {
  const key = readKey(request.url());
  if (key) publicReads.set(key, 'request failed');
  failedPost(request, 'request failed');
});

// On release, lose one cold snapshot response. The public feed must recover
// on its own while the same wallet stays on the same page.
let interruptedSnapshot = false;
await page.route('**/1/public/event-snapshot/**', async route => {
  const sections = new URL(route.request().url()).searchParams.get('include')?.split(',');
  if (interruptedSnapshot || !sections?.includes('notes')) return route.fallback();
  interruptedSnapshot = true;
  return route.abort('timedout');
});
// An incomplete public history response must recover too. A successful read
// from the other chains must not hide this chain's missing first page.
let interruptedEvents = false;
await page.route('**/global/public/events?**', async route => {
  const params = new URL(route.request().url()).searchParams;
  if (interruptedEvents || params.get('chainId') !== '1' || params.get('page') !== '1') return route.fallback();
  interruptedEvents = true;
  return route.abort('timedout');
});
const inputs = await hold(page, isPortfolioInput);

try {
  await open(page, '/portfolio');
  check(await connect(page), 'the read-only wallet connects');
  await sleep(2000);
  const signIn = page.getByTestId('portfolio-sign-in').first();
  if (await signIn.isVisible().catch(() => false)) await signIn.click().catch(() => {});
  await sleep(1500);
  check(await unlockWithWallet(page), 'the account unlocks with a wallet signature');

  // While held: sample the page for 20 s.
  let shimmer = 0;
  const summary = page.getByTestId('portfolio-summary');
  const loadingFigures = summary.getByRole('status', { name: /^(My private balance|Yield earned|Pending) loading$/ });
  const zeros: string[] = [];
  let header = '';
  for (let i = 0; i < 40; i++) {
    shimmer = Math.max(shimmer, await loadingFigures.count());
    const body = await summary.innerText();
    header = body.slice(0, 200).replace(/\s+/g, ' ');
    for (const re of [ZERO_USD, ZERO_COIN]) {
      const m = re.exec(body);
      if (m) zeros.push(body.slice(Math.max(0, m.index - 30), m.index + 20).replace(/\s+/g, ' '));
    }
    await sleep(500);
  }
  await s.shot('inputs-held');
  check(inputs.held() > 0, 'the portfolio inputs were held', `${inputs.held()} requests`);
  check(shimmer > 0, 'a figure that is not known yet is a shimmer', header);
  check(zeros.length === 0, 'no "$0.00" or "0 USDC" while the inputs are held', [...new Set(zeros)].slice(0, 3).join(' | '));
  await s.guardStep('portfolio, inputs held');

  inputs.release();
  // Released: the shimmer gives way to real figures.
  let settled = false;
  for (let i = 0; i < 120 && !settled; i++) {
    await sleep(500);
    const text = await summary.innerText();
    settled = (await loadingFigures.count()) === 0
      && /My private balance\s*\$0\.00\b/.test(text)
      && /Yield earned\s*\$0\.00\b/.test(text)
      && /Pending\s*(?:i\s*)?\$0\.00\b/.test(text);
  }
  await s.shot('inputs-in');
  const text = await summary.innerText();
  check(interruptedEvents, 'interrupted the first mainnet history page');
  check(interruptedSnapshot, 'interrupted the first mainnet snapshot');
  if (!settled) {
    console.log('Last public responses:', Object.fromEntries(publicReads));
    console.log('Unsuccessful POST hosts:', [...failedPosts]);
    const chains = [...publicReads.keys()].filter(key => key.startsWith('history/')).map(key => key.slice(8));
    const missing = await page.evaluate(({ owner, chains }) => chains.filter(cid => {
      const stored = sessionStorage.getItem('ppv2_account_export_v2_' + owner + '_' + cid + '_prod');
      return !stored || !BigInt(JSON.parse(stored).syncCursor || 0);
    }), { owner: s.address, chains });
    console.log('Chains without a stored discovery cursor:', missing);
  }
  check(settled, 'the real figures replace the shimmer once the inputs land', text.slice(0, 200).replace(/\s+/g, ' '));
  await s.guardStep('portfolio, inputs in');
  check(s.refusedSends.length === 0, 'nothing asked the wallet to send', s.refusedSends.join(', '));
} catch (e) {
  check(false, 'the smoke ran to the end', String(e).slice(0, 300));
}
await finish('portfolio loading', s.browser);
