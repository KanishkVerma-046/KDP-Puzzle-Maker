/*
 * Security and cache headers, generated from config (`siteFeatures`, src/config/site.ts).
 * Imported by astro.config.mjs, so relative imports only.
 *
 * The Content-Security-Policy comes in two parts:
 *   - Astro's CSP (`security.csp`, `astroCsp` below): a <meta> on every page with hashes of
 *     the scripts and styles Astro emits, plus ours (ThemeScript adds its own hash). No
 *     'unsafe-inline' and no 'unsafe-eval'.
 *   - The `_headers` file (`headersFile`): what a <meta> policy can't carry, frame-ancestors.
 *     A browser enforces both policies, so the header holds nothing else.
 *
 * Ads mode (`ads: true`, once `site.adsensePublisherId` is set) broadens the policy for
 * Google AdSense, whose scripts load more scripts, frames and images from Google's hosts and
 * set inline style attributes. Google publishes no fixed host list, so check the browser
 * console on a page with an ad before going live (docs/decisions.md, T18b).
 */

import { createHash } from 'node:crypto';
import type { AstroUserConfig } from 'astro';

/** The CSP source for an inline script or style Astro doesn't process (`Astro.csp.insertScriptHash`). */
export const cspHash = (code: string): `sha256-${string}` => `sha256-${createHash('sha256').update(code).digest('base64')}`;

/** Cloudflare Web Analytics: the beacon script, and where it sends page views. */
export const CLOUDFLARE_ANALYTICS = {
  beacon: 'https://static.cloudflareinsights.com/beacon.min.js',
  scriptOrigin: 'https://static.cloudflareinsights.com',
  reportOrigin: 'https://cloudflareinsights.com',
} as const;

/**
 * Google Tag Manager and the Google Analytics 4 tag it loads: Google's published CSP for them
 * (developers.google.com/tag-platform/security/guides/csp). A container tag of another kind
 * (a Custom HTML tag, another vendor) needs its own hosts here, and GTM's preview mode isn't
 * allowed; check the browser console after publishing a container change.
 */
export const GOOGLE_TAG_MANAGER = {
  container: 'https://www.googletagmanager.com/gtm.js',
  scripts: ['https://*.googletagmanager.com'],
  connect: ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com'],
  images: ['https://*.google-analytics.com', 'https://*.googletagmanager.com'],
} as const;

/** Google AdSense hosts for ads mode: the loader, its ad frames and the consent messages. */
const ADSENSE = {
  scripts: [
    'https://pagead2.googlesyndication.com',
    'https://*.googlesyndication.com',
    'https://*.google.com',
    'https://*.gstatic.com',
    'https://*.doubleclick.net',
    'https://*.adtrafficquality.google',
  ],
  frames: ['https://*.googlesyndication.com', 'https://*.doubleclick.net', 'https://*.google.com'],
};

/** The Google Form embedded on /contact (`site.feedbackFormUrl`). */
export const GOOGLE_FORMS_ORIGIN = 'https://docs.google.com';

export interface CspFeatures {
  analytics: boolean;
  /** Google Tag Manager is set (`site.googleTagManagerId`). */
  gtm: boolean;
  ads: boolean;
  /** The feedback form is set: frames from Google Forms. */
  form: boolean;
}

/** Astro's `security.csp` object form. */
export type AstroCsp = Exclude<NonNullable<AstroUserConfig['security']>['csp'], boolean | undefined>;
type Resource = NonNullable<NonNullable<AstroCsp['styleDirective']>['resources']>[number];

/** The `security.csp` option for astro.config.mjs. */
export function astroCsp({ analytics, gtm, ads, form }: CspFeatures): AstroCsp & Required<Pick<AstroCsp, 'directives' | 'scriptDirective' | 'styleDirective'>> {
  const scripts = [
    "'self'",
    ...(analytics ? [CLOUDFLARE_ANALYTICS.scriptOrigin] : []),
    ...(gtm ? GOOGLE_TAG_MANAGER.scripts : []),
    ...(ads ? ADSENSE.scripts : []),
  ];
  const styles: Resource[] = ["'self'", ...(ads ? [{ resource: "'unsafe-inline'", kind: 'attribute' } as const] : [])];
  const connect = [
    "'self'",
    ...(analytics ? [CLOUDFLARE_ANALYTICS.reportOrigin] : []),
    ...(gtm && !ads ? GOOGLE_TAG_MANAGER.connect : []),
    ...(ads ? ['https:'] : []),
  ];
  // Ads draw images from many hosts (https: covers Google Analytics too).
  const images = ["'self'", 'data:', ...(ads ? ['https:'] : gtm ? GOOGLE_TAG_MANAGER.images : [])];
  const frames = [...(ads ? ADSENSE.frames : []), ...(form ? [GOOGLE_FORMS_ORIGIN] : [])];
  return {
    algorithm: 'SHA-256',
    directives: [
      "default-src 'self'",
      // data: for small SVGs in the CSS (Tailwind).
      `img-src ${images.join(' ')}`,
      "font-src 'self'",
      `connect-src ${connect.join(' ')}`,
      // The puzzle and PDF workers are bundled files on our origin.
      "worker-src 'self'",
      "manifest-src 'self'",
      `frame-src ${frames.length > 0 ? frames.join(' ') : "'none'"}`,
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ],
    scriptDirective: { resources: scripts },
    styleDirective: { resources: styles },
  };
}

/** Features no page uses, switched off for this page and any frame. Only names browsers know. */
export const PERMISSIONS_POLICY = [
  'accelerometer',
  'camera',
  'display-capture',
  'geolocation',
  'gyroscope',
  'hid',
  'magnetometer',
  'microphone',
  'midi',
  'payment',
  'serial',
  'usb',
  'xr-spatial-tracking',
]
  .map((feature) => `${feature}=()`)
  .join(', ');

const YEAR = 31_536_000;
const DAY = 86_400;

/**
 * The `_headers` file. HTML gets no Cache-Control from us: Pages' default
 * (`public, max-age=0, must-revalidate`) revalidates it on every visit, and a Cache-Control
 * on /* would be joined with each path's own value. Hashed build files (scripts, styles,
 * fonts, the PDF fonts and word lists under /_astro/) are immutable; the files with fixed
 * names (icons, manifest, social images, the printables' PDFs, previews and pins) are cached
 * for a day: their URLs are stable, and a deploy can change what they hold.
 *
 * Every pages.dev host answers `noindex`, whatever `site.indexable` says: preview
 * deployments (`<hash>.kdp-puzzle-maker.pages.dev`) stay reachable after launch (the Bulk
 * Redirect leaves subdomains alone, docs/launch.md), and only the custom domain is indexed.
 * Indexing on pages.dev itself is already blocked: `site.test.ts` refuses `indexable` while
 * `site.url` is the pages.dev address.
 */
export function headersFile(): string {
  const rules: [string, string[]][] = [
    [
      '/*',
      [
        'X-Content-Type-Options: nosniff',
        'Referrer-Policy: strict-origin-when-cross-origin',
        `Permissions-Policy: ${PERMISSIONS_POLICY}`,
        'X-Frame-Options: DENY',
        "Content-Security-Policy: frame-ancestors 'none'",
      ],
    ],
    ...['https://:project.pages.dev/*', 'https://:version.:project.pages.dev/*'].map(
      (host): [string, string[]] => [host, ['X-Robots-Tag: noindex']],
    ),
    ['/_astro/*', [`Cache-Control: public, max-age=${YEAR}, immutable`]],
    ...['/og/*', '/printables/*', '/favicon.svg', '/favicon.ico', '/apple-touch-icon.png', '/icon-*', '/site.webmanifest'].map(
      (path): [string, string[]] => [path, [`Cache-Control: public, max-age=${DAY}`]],
    ),
  ];
  return `${rules.map(([path, headers]) => `${path}\n${headers.map((h) => `  ${h}`).join('\n')}`).join('\n')}\n`;
}
