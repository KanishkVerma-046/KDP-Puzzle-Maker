/*
 * Google Tag Manager (`site.googleTagManagerId`): the inline script that runs before the
 * container loads. It sets Google Consent Mode defaults, then the owner's snippet (the
 * dataLayer, gtag() and the 'js' event).
 *
 * The site has no consent banner, so the defaults are the choice: in the EEA, the UK and
 * Switzerland, where analytics cookies need consent first, every storage type stays denied
 * (Google Analytics sets no cookies there). Elsewhere analytics storage is granted. Ad storage,
 * ad user data and ad personalisation are denied everywhere: the site shows no ads, and ads
 * mode brings its own consent tool (docs/launch.md, AdSense). /privacy says the same.
 */

/** EU member states, plus Iceland, Liechtenstein and Norway (the EEA), the UK and Switzerland. */
export const CONSENT_REGIONS = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH',
] as const;

const DENIED = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' } as const;

/** The consent defaults, in order: the regional one first (Consent Mode applies the most specific). */
export const CONSENT_DEFAULTS = [
  { ...DENIED, region: [...CONSENT_REGIONS] },
  { ...DENIED, analytics_storage: 'granted' },
] as const;

/** The container's address. */
export const gtmSrc = (id: string): string => `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;

/** The inline script (its hash goes into the page's CSP). */
export const gtmInlineScript = (): string =>
  [
    'window.dataLayer = window.dataLayer || [];',
    'function gtag(){dataLayer.push(arguments);}',
    ...CONSENT_DEFAULTS.map((defaults) => `gtag('consent', 'default', ${JSON.stringify(defaults)});`),
    "gtag('js', new Date());",
  ].join('\n');
