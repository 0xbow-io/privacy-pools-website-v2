import { ScrollViewStyleReset } from 'expo-router/html';
import { type PropsWithChildren } from 'react';

import { THEME_BOOTSTRAP_SCRIPT } from '../services/theme-bootstrap';
import socialMeta from '../config/social-meta.json';

// Web-only document shell for the Expo Router static export. Without this file
// Expo falls back to the app `slug` ("privacy-pools") as the <title> and emits
// no social meta tags (QA-11). Everything here is server-rendered into the HTML
// head at export time; runtime per-route titles can still override via
// expo-router's <Head>.

// One source with scripts/inject-social-meta.mjs, the step that actually puts
// these tags into the single-output served shell.
const TITLE = socialMeta.title;
const DESCRIPTION = socialMeta.description;
const URL = process.env.EXPO_PUBLIC_APP_ORIGIN?.trim().replace(/\/+$/, '') || socialMeta.url;
const OG_IMAGE = `${URL}/${socialMeta.images[0].file}`;

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="color-scheme" content="light dark" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />

        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />

        {/* Open Graph */}
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content={TITLE} />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:url" content={URL} />
        <meta property="og:image" content={OG_IMAGE} />

        {/* Twitter / X card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={TITLE} />
        <meta name="twitter:description" content={DESCRIPTION} />
        <meta name="twitter:image" content={OG_IMAGE} />

        {/* Disable body scrolling on web so ScrollView children scroll instead. */}
        <ScrollViewStyleReset />

        {/* Static-export theme bootstrap. The current web.output="single"
            build does not render this document; scripts/inject-social-meta.mjs
            inserts the same metadata and theme bootstrap into its served shell.
            Keep both paths aligned and covered by the export-script tests.
            If CSP gains script-src, authorize this inline script with a
            hash/nonce so theme selection still runs before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
