// The exported SPA replaces #root with createRoot (it does not hydrate).
// Reuse the public document’s heading and description for the first paint.
import React from 'react';
import { ACTIVE_APP_ENVIRONMENT, STAGING_ONLY_HOSTNAMES } from '../config/app-environment';
import { COMPACT_HERO_TYPE } from '../config/landing-hero';
import { V1_BANNER } from '../config/v1-banner';
import { MOVE_FROM_V1_ENABLED } from '../config/v1-move';
import { YIELD_PAUSE_BANNER_TEXT } from '../config/yield-deposits-paused';
import { BLACK_LOGO_PATH } from '../config/logo-path';
import { SkulletBox, SkeletonTheme } from '../components/ui/skullet-box.web';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { LANDING, STEPS, QUESTIONS } from '../config/landing-content';
import { footerLinks } from '../config/footer-links';
import { DOCS_URL, SUPPORT_TELEGRAM_URL } from '../config/support';
import { THEME_BOOTSTRAP_SCRIPT } from '../services/theme-bootstrap';
import { META } from './social-meta-tags.mjs';

function BootBrand() {
  return <svg className="boot-brand" viewBox="0 0 312 312" aria-hidden="true"><path d={BLACK_LOGO_PATH} fill="currentColor" /></svg>;
}

function LandingDocument() {
  return <main id="landing-document">
    <h1>{LANDING.hero.prefix} <span>{LANDING.hero.phrases[0]}</span></h1>
    <p><span>{LANDING.hero.sentences[0]}</span>{' '}{LANDING.hero.sentences[1]}{'\n'}{LANDING.hero.sentences[2]}</p>
    <BootBrand />
    <div className="boot-card" role="status" aria-label="Loading actions">
      <SkeletonTheme mode="system"><div className="boot-fields" aria-hidden="true">
        <SkulletBox width="100%" height={38} radius={8} />
        {[0, 1].map(i => <div className="boot-field" key={i}>
          <SkulletBox width={64} height={12} radius={4} />
          <SkulletBox width={120} height={28} radius={6} />
        </div>)}
        <SkulletBox width="100%" height={38} radius={8} />
      </div></SkeletonTheme>
    </div>
    <section>
      <h2>{LANDING.balance.title}</h2>
      <p>{LANDING.balance.body}</p>
      {STEPS.map(step => <section key={step.number}>
        <h3>{step.title}</h3><p>{step.copy}</p>
      </section>)}
    </section>
    <section>
      <h2>{LANDING.payments.title}</h2><p>{LANDING.payments.body}</p>
      <a href="/?action=request">Create a request</a>
    </section>
    <section>
      <h2>{LANDING.custody.title}</h2><p>{LANDING.custody.body}</p>
      <a href="/explore">Explore pools</a>
    </section>
    <section>
      <h2>{LANDING.sdk.title}</h2><p>{LANDING.sdk.body}</p><p>{LANDING.sdk.detail}</p>
      <p><a href={LANDING.sdk.href}>Explore the SDK</a></p>
      <a href={SUPPORT_TELEGRAM_URL}>Talk to the team</a>
    </section>
    <section>
      <h2>{LANDING.disclosure.title}</h2><p>{LANDING.disclosure.body}</p><p>{LANDING.disclosure.detail}</p>
      <a href={LANDING.disclosure.href}>{LANDING.disclosure.linkLabel}</a>
    </section>
    <section>
      <h2>{LANDING.faqTitle}</h2>
      <a href={DOCS_URL}>Read the docs</a>
      {QUESTIONS.map(item => <section key={item.question}>
        <h3>{item.question}</h3><p>{item.answer}</p>
      </section>)}
    </section>
    <section>
      <h2>{LANDING.cta.title}</h2><p>{LANDING.cta.body}</p>
      <a href="/?action=shield">Start shielding</a>
    </section>
    <footer>
      <p>Privacy Pools is built by <a href={LANDING.builder.url}>{LANDING.builder.name}</a></p>
      <nav aria-label="Footer">{footerLinks.filter(link => link.href && link.label !== 'Support').map(link =>
        <p key={link.label}><a href={link.href}>{link.label === 'Github' ? 'GitHub' : link.label === 'Privacy' ? 'Privacy policy' : link.label}</a></p>,
      )}</nav>
    </footer>
  </main>;
}

const dist = resolve(process.argv[2] ?? 'dist');
const file = join(dist, 'index.html');
const marker = /<!-- landing-document:start -->[\s\S]*?<!-- landing-document:end -->/g;
let html = readFileSync(file, 'utf8').replace(marker, '');
if (!html.includes('<div id="root"></div>')) throw new Error('Expected the empty Expo single-output root');
const document = renderToStaticMarkup(<div id="boot-frame">
  {YIELD_PAUSE_BANNER_TEXT && <div id="boot-banner">{YIELD_PAUSE_BANNER_TEXT}</div>}
  {MOVE_FROM_V1_ENABLED && ACTIVE_APP_ENVIRONMENT !== 'staging' && <div id="boot-v1-banner"><i /><span>{V1_BANNER.map(({ text, href }) =>
    href ? <a key={text} href={href}>{text}</a> : text)}</span></div>}
  <div id="boot-viewport">
    <LandingDocument />
    <div id="app-boot" role="status" aria-label="Loading Privacy Pools"><BootBrand /></div>
  </div>
</div>);
html = html.replace('<div id="root"></div>', `<div id="root"><!-- landing-document:start -->${document}<!-- landing-document:end --></div>`);
html = html.replace(/<noscript>[\s\S]*?<\/noscript>\s*/, '');
const url = `${META.url.replace(/\/+$/, '')}/`;
const organizationId = `${LANDING.builder.url}/#organization`;
const graph = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Organization', '@id': organizationId, name: LANDING.builder.name, url: LANDING.builder.url },
    { '@type': 'WebSite', '@id': `${url}#website`, name: META.title, url, description: META.description, publisher: { '@id': organizationId } },
  ],
};
const head = `<style>
#landing-document { box-sizing: border-box; width: 100%; overflow-y: auto; padding: 32px max(24px, calc((100% - 800px) / 2)); font: 18px/1.6 var(--pp-font-regular); color: #171717; background: white; }
#landing-document h1, #landing-document h2 { line-height: 1.2; white-space: pre-line; }
#landing-document section { margin-block: 32px; }
#landing-document a { color: inherit; text-decoration: underline; }
#landing-document :is(.boot-card,.boot-brand) { display: none; }
#boot-frame { width:100%; overflow:auto; }
#boot-banner, #boot-v1-banner, #app-boot { display: none; }
/* Match the live scroll port even when the notice wraps on narrow phones. */
:is([data-landing-hero],[data-app-boot]) #boot-frame { display:flex; flex-direction:column; height:100dvh; }
:is([data-landing-hero],[data-app-boot]) #boot-banner {
  display:block; padding:6px 16px; border-bottom:1px solid var(--pp-border); text-align:center;
  font:500 12px/16px var(--pp-font-medium); color:var(--pp-text); background:var(--pp-warning-bg);
}
:is([data-landing-hero],[data-app-boot]) #boot-v1-banner {
  display:flex; align-items:center; justify-content:center; gap:10px; padding:12px 16px;
  font:14px/20px var(--pp-font-medium); color:#FFFFFF; background:#C62828;
}
/* Holds the warning icon's place. */
#boot-v1-banner i { flex:none; width:16px; height:16px; }
#boot-v1-banner a { color:inherit; font-family:var(--pp-font-semi-bold); text-decoration:underline; }
[data-landing-staging] #boot-v1-banner { display:none; }
:is([data-landing-hero],[data-app-boot]) #boot-viewport { position:relative; flex:1; min-height:0; container-type:size; }
[data-app-boot] #app-boot { display: block; color: var(--pp-text); }
[data-app-boot] body:has(#app-boot) { background: var(--pp-background); }
[data-app-boot] #app-boot .boot-brand,
[data-landing-hero] #landing-document .boot-brand { display: block; position: absolute; top: 16px; left: var(--boot-brand-left, max(23px, calc((100vw - 1280px)/2 + 23px))); width: 35px; height: 35px; }
@media (max-width: 399px) { :root { --boot-brand-left: 19px; } }
[data-landing-hero] #landing-document .boot-card { display: block; box-sizing: border-box; width: min(540px, calc(100vw - 40px)); margin: 22px auto; padding: 16px; border: 1px solid var(--pp-border); border-radius: 16px; background: var(--pp-card-background); }
.boot-fields { display: grid; gap: 12px; grid-template-rows: 38px 1.2fr 1fr 38px; min-height: 492px; }
.boot-field { display: grid; align-content: center; gap: 16px; padding: 16px; background: var(--pp-background-secondary); border-radius: var(--pp-radius-inner); }
/* Approximate the default Shield face, including the extra production yield row. */
[data-landing-staging] .boot-fields { min-height:416px; }
@media (max-width:540px) {
  .boot-fields { min-height:456px; }
  [data-landing-staging] .boot-fields { min-height:388px; }
  @media (max-height:850px) {
    .boot-fields { min-height:384px; }
    [data-landing-staging] .boot-fields { min-height:324px; }
  }
}
@media (max-width: 374px) { [data-landing-hero] #landing-document > p span { display: block; } }
@media (min-width: 1024px) { [data-landing-hero] #landing-document .boot-card { position: absolute; right: max(20px, calc((100vw - 1120px)/2)); top: max(127px, calc(50dvh - 296.5px)); top: max(127px, calc(50cqh - 296.5px)); width: 480px; margin: 0; } }
@media (scripting: enabled) { #landing-document { display: none; } }
/* Only a fresh home visit without navigation parameters opts in. React replaces this document
   on mount. The rest of the no-JavaScript story stays out of the first paint. */
[data-landing-hero] body { margin: 0; background: var(--pp-background); }
[data-landing-hero] #landing-document {
  display: block; max-width: 580px; margin: 0 auto; padding: 91px 20px 0;
  color: var(--pp-text); background: transparent; text-align: left;
}
[data-landing-hero] #landing-document > :is(section, footer) { display: none; }
[data-landing-hero] #landing-document h1 {
  margin: 0; font-family: var(--pp-font-medium); ${COMPACT_HERO_TYPE}
}
[data-landing-hero] #landing-document h1 span { display: block; }
[data-landing-hero] #landing-document > p {
  max-width: 440px; margin: 18px 0 0; color: var(--pp-text-secondary);
  font: 400 16px/24px var(--pp-font-regular); white-space: pre-line;
}
@media (max-width: 540px) { [data-landing-hero] #landing-document > :is(h1, p) { padding-left: 8px; } [data-landing-hero] #landing-document > p { margin-top: 12px; } }
@media (max-width:540px) and (max-height:800px) { [data-landing-hero] #landing-document h1 { font-size:36px; } }
@media (min-width: 930px) { [data-landing-hero] #landing-document { padding-top: 107px; } }
@media (min-width: 1024px) {
  [data-landing-hero] #landing-document {
    display: flex; flex-direction: column; justify-content: center; min-height: 100dvh; min-height: 100cqh;
    width: calc(100% - 40px); max-width: 1120px; padding: 95px 0 88px;
  }
  [data-landing-hero] #landing-document h1 { font-size: 72px; line-height: 78px; font-weight: 500; letter-spacing: -2px; }
  [data-landing-hero] #landing-document > p { margin: 24px 0 0; font-size: 18px; line-height: 28px; }
}
</style>
<script>
${THEME_BOOTSTRAP_SCRIPT}
try {
  const homeSearch = ['', '?env=staging', '?env=prod'].includes(location.search);
  if (location.pathname === '/' && homeSearch && !location.hash &&
      localStorage.length === 0 && sessionStorage.length === 0) {
    document.documentElement.setAttribute('data-landing-hero', '');
    const staging = location.search ? location.search === '?env=staging' : ${ACTIVE_APP_ENVIRONMENT === 'staging'};
    if (staging || ${JSON.stringify(STAGING_ONLY_HOSTNAMES)}.includes(location.hostname)) {
      document.documentElement.setAttribute('data-landing-staging', '');
    }
  } else if (['/', '/portfolio', '/explore'].includes(location.pathname) || location.pathname.startsWith('/chains/')) {
    document.documentElement.setAttribute('data-app-boot', '');
  }
} catch {}
</script>
<script type="application/ld+json">${JSON.stringify(graph).replace(/</g, '\\u003c')}</script>`;
// Separate markers keep repeated exports idempotent without matching app styles.
html = html.replace(/<!-- landing-head:start -->[\s\S]*?<!-- landing-head:end -->/g, '');
html = html.replace('</head>', `<!-- landing-head:start -->${head}<!-- landing-head:end --></head>`);
writeFileSync(file, html);
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</loc></url></urlset>\n`);
const robots = readFileSync(join(dist, 'robots.txt'), 'utf8').replace(/^Sitemap:.*\n?/gm, '').trimEnd();
writeFileSync(join(dist, 'robots.txt'), `${robots}\n\nSitemap: ${url}sitemap.xml\n`);
console.log('Rendered existing landing content, structured data and sitemap');
