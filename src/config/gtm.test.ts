import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { CONSENT_DEFAULTS, CONSENT_REGIONS, GTM_LOAD_DELAY_MS, gtmInlineScript, gtmLoaderScript, gtmSrc } from './gtm';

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

  describe('loads the container late', () => {
    const src = gtmSrc('GTM-W444Q76B');

    /** Runs the loader against a stand-in page. */
    function open(readyState: 'loading' | 'complete' = 'loading') {
      const listeners = new Map<string, Set<() => void>>();
      const added: { src?: string; async?: boolean }[] = [];
      let timer: { run: () => void; ms: number } | null = null;
      const page = {
        document: { readyState, createElement: () => ({}), head: { appendChild: (s: object) => added.push(s) } },
        addEventListener: (type: string, fn: () => void) => listeners.set(type, (listeners.get(type) ?? new Set()).add(fn)),
        removeEventListener: (type: string, fn: () => void) => listeners.get(type)?.delete(fn),
        setTimeout: (run: () => void, ms: number) => ((timer = { run, ms }), 1),
        clearTimeout: () => (timer = null),
      };
      runInNewContext(gtmLoaderScript(src), page);
      return {
        added,
        fire: (type: string) => [...(listeners.get(type) ?? [])].forEach((fn) => fn()),
        timer: () => timer,
      };
    }

    it('not while the page loads, but a while after its load event', () => {
      const page = open();
      expect(page.added).toEqual([]);
      expect(page.timer()).toBeNull();
      page.fire('load');
      expect(page.added).toEqual([]);
      expect(page.timer()!.ms).toBe(GTM_LOAD_DELAY_MS);
      page.timer()!.run();
      expect(page.added).toEqual([{ src, async: true }]);
    });

    it('starts the wait at once if the page has already loaded', () => {
      expect(open('complete').timer()!.ms).toBe(GTM_LOAD_DELAY_MS);
    });

    it.each(['pointerdown', 'keydown', 'touchstart', 'scroll'])('at once on the visitor’s first %s, and only once', (type) => {
      const page = open();
      page.fire(type);
      page.fire(type);
      page.fire('keydown');
      expect(page.added).toEqual([{ src, async: true }]);
      page.fire('load');
      page.timer()?.run();
      expect(page.added).toHaveLength(1);
    });
  });
});
