import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { CONSENT_DEFAULTS, CONSENT_REGIONS, gtmInlineScript, gtmSrc } from './gtm';

describe('Google Tag Manager', () => {
  it('loads the container by its ID', () => {
    expect(gtmSrc('GTM-W444Q76B')).toBe('https://www.googletagmanager.com/gtm.js?id=GTM-W444Q76B');
  });

  it('denies every storage type in the EEA, the UK and Switzerland, and ads everywhere', () => {
    expect(CONSENT_REGIONS).toHaveLength(32);
    expect(new Set(CONSENT_REGIONS).size).toBe(32);
    expect(CONSENT_REGIONS).toEqual(expect.arrayContaining(['DE', 'FR', 'IE', 'NO', 'IS', 'LI', 'GB', 'CH']));
    const [regional, rest] = CONSENT_DEFAULTS;
    expect(regional).toMatchObject({ ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' });
    expect(regional.region).toEqual([...CONSENT_REGIONS]);
    expect(rest).toEqual({ ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
  });

  it('sets the consent defaults before the js event, so the first tag sees them', () => {
    const code = gtmInlineScript();
    const consent = code.indexOf("gtag('consent', 'default'");
    expect(code.startsWith('window.dataLayer = window.dataLayer || [];')).toBe(true);
    expect(consent).toBeGreaterThan(code.indexOf('function gtag(){dataLayer.push(arguments);}'));
    expect(code.lastIndexOf("gtag('consent', 'default'")).toBeLessThan(code.indexOf("gtag('js', new Date());"));
  });

  it('runs: the dataLayer gets both defaults, then the js event', () => {
    // As in a browser: `window` is the global object, so `dataLayer` is `window.dataLayer`.
    const page: { window?: unknown; dataLayer?: unknown[] } = {};
    page.window = page;
    runInNewContext(gtmInlineScript(), page);
    const layer = page.dataLayer!.map((args) => Array.from(args as ArrayLike<unknown>));
    expect(layer.map((args) => args[0])).toEqual(['consent', 'consent', 'js']);
    expect(layer[0]![2]).toEqual(CONSENT_DEFAULTS[0]);
    expect(layer[1]![2]).toEqual(CONSENT_DEFAULTS[1]);
  });
});
