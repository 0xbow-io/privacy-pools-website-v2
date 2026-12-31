// The strip above the app about v1. PURE module: the landing document
// (scripts/render-landing-document.tsx) draws the same strip before the app loads.
import { V1_URL } from './site-urls';

/** In order; a part with an href is a link. */
export const V1_BANNER: readonly { text: string; href?: string }[] = [
  { text: 'You\'re on v2. Funds in Privacy Pools v1 are at risk. Please ' },
  { text: 'migrate', href: '/move-from-v1' },
  { text: ' or ' },
  { text: 'withdraw from v1', href: V1_URL },
  { text: ', ' },
  { text: 'learn more', href: 'https://0xbow.io/blog/pqai-update-privacy-pools-v1-deposits-frozen-v2-migration-live' },
  { text: '.' },
];

const PAGES = ['/portfolio', '/explore', '/ecosystem', '/chains', '/transactions', '/payroll'];
/** Dialogs drawn over the page that was open (the transparentModal routes in app/_layout.tsx). */
const DIALOGS = ['/pay', '/import-note', '/receive', '/verify', '/audit', '/wallet-receive'];
const isUnder = (pathname: string, routes: string[]) => routes.some((route) => pathname === route || pathname.startsWith(`${route}/`));

/**
 * `behind` keeps the strip's place, dimmed and inert like the page under the
 * dialog, so that page does not jump when a dialog opens or closes.
 */
export function v1BannerOn(pathname: string): 'shown' | 'behind' | 'hidden' {
  if (pathname === '/' || isUnder(pathname, PAGES)) return 'shown';
  return isUnder(pathname, DIALOGS) ? 'behind' : 'hidden';
}
