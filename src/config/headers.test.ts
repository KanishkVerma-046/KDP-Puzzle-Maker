import { describe, expect, it } from 'vitest';
import { astroCsp, CLOUDFLARE_ANALYTICS, GOOGLE_FORMS_ORIGIN, GOOGLE_TAG_MANAGER, headersFile, PERMISSIONS_POLICY } from './headers';

const strict = { analytics: false, gtm: false, ads: false, form: false };
const directive = (directives: string[], name: string) => directives.find((d) => d.startsWith(`${name} `));

describe('astroCsp (the per-page <meta> policy)', () => {
  it('allows only our own origin by default, with no inline anything', () => {
    const csp = astroCsp(strict);
    expect(csp.scriptDirective.resources).toEqual(["'self'"]);
    expect(csp.styleDirective.resources).toEqual(["'self'"]);
    expect(directive(csp.directives, 'default-src')).toBe("default-src 'self'");
    expect(directive(csp.directives, 'object-src')).toBe("object-src 'none'");
    expect(directive(csp.directives, 'connect-src')).toBe("connect-src 'self'");
    expect(JSON.stringify(csp)).not.toMatch(/unsafe-(inline|eval)|https:\/\//);
  });

  it('allows the workers, the preview fonts and inline SVG images', () => {
    const { directives } = astroCsp(strict);
    expect(directive(directives, 'worker-src')).toBe("worker-src 'self'");
    expect(directive(directives, 'font-src')).toBe("font-src 'self'");
    expect(directive(directives, 'img-src')).toBe("img-src 'self' data:");
  });

  it('adds Cloudflare Web Analytics only when it is on', () => {
    const csp = astroCsp({ ...strict, analytics: true });
    expect(csp.scriptDirective.resources).toEqual(["'self'", CLOUDFLARE_ANALYTICS.scriptOrigin]);
    expect(directive(csp.directives, 'connect-src')).toBe(`connect-src 'self' ${CLOUDFLARE_ANALYTICS.reportOrigin}`);
  });

  it('adds Google Tag Manager and Google Analytics only when GTM is on, with no inline anything', () => {
    const csp = astroCsp({ ...strict, gtm: true });
    expect(csp.scriptDirective.resources).toEqual(["'self'", 'https://*.googletagmanager.com']);
    expect(directive(csp.directives, 'connect-src')).toBe(`connect-src 'self' ${GOOGLE_TAG_MANAGER.connect.join(' ')}`);
    expect(directive(csp.directives, 'img-src')).toBe(`img-src 'self' data: ${GOOGLE_TAG_MANAGER.images.join(' ')}`);
    expect(directive(csp.directives, 'frame-src')).toBe("frame-src 'none'");
    expect(JSON.stringify(csp)).not.toMatch(/unsafe-(inline|eval)/);
    // Ads mode's https: already covers Google Analytics' images and reports.
    const both = astroCsp({ ...strict, gtm: true, ads: true });
    expect(directive(both.directives, 'img-src')).toBe("img-src 'self' data: https:");
    expect(directive(both.directives, 'connect-src')).toBe("connect-src 'self' https:");
  });

  it('broadens the policy in ads mode, without unsafe-eval or inline scripts', () => {
    const csp = astroCsp({ ...strict, ads: true });
    expect(csp.scriptDirective.resources).toContain('https://pagead2.googlesyndication.com');
    expect(csp.styleDirective.resources).toContainEqual({ resource: "'unsafe-inline'", kind: 'attribute' });
    expect(directive(csp.directives, 'frame-src')).toMatch(/googlesyndication/);
    expect(JSON.stringify(csp.scriptDirective)).not.toMatch(/unsafe/);
  });

  it('frames nothing by default, and only Google Forms once the feedback form is set', () => {
    expect(directive(astroCsp(strict).directives, 'frame-src')).toBe("frame-src 'none'");
    const form = astroCsp({ ...strict, form: true });
    expect(directive(form.directives, 'frame-src')).toBe(`frame-src ${GOOGLE_FORMS_ORIGIN}`);
    expect(form.scriptDirective.resources).toEqual(["'self'"]);
    const both = directive(astroCsp({ ...strict, ads: true, form: true }).directives, 'frame-src');
    expect(both).toMatch(/googlesyndication/);
    expect(both).toContain(GOOGLE_FORMS_ORIGIN);
  });
});

describe('headersFile (Cloudflare Pages _headers)', () => {
  const file = headersFile();
  const rule = (path: string) => {
    const block = file.split(/\n(?=\S)/).find((b) => b.startsWith(`${path}\n`));
    return block?.trim().split('\n').slice(1).map((line) => line.trim()) ?? [];
  };

  it('keeps every pages.dev host out of search results: previews and the production alias (launch.md)', () => {
    expect(rule('https://:project.pages.dev/*')).toEqual(['X-Robots-Tag: noindex']);
    expect(rule('https://:version.:project.pages.dev/*')).toEqual(['X-Robots-Tag: noindex']);
  });

  it('sends the security headers on every response', () => {
    expect(rule('/*')).toEqual([
      'X-Content-Type-Options: nosniff',
      'Referrer-Policy: strict-origin-when-cross-origin',
      `Permissions-Policy: ${PERMISSIONS_POLICY}`,
      'X-Frame-Options: DENY',
      "Content-Security-Policy: frame-ancestors 'none'",
    ]);
  });

  it('caches hashed build files for a year and the fixed-name files for a day', () => {
    expect(rule('/_astro/*')).toEqual(['Cache-Control: public, max-age=31536000, immutable']);
    for (const path of ['/og/*', '/printables/*', '/favicon.svg', '/favicon.ico', '/apple-touch-icon.png', '/site.webmanifest']) {
      expect(rule(path)).toEqual(['Cache-Control: public, max-age=86400']);
    }
  });

  it('never sets Cache-Control on /* (Pages would join two values), so HTML keeps Pages’ revalidate-every-time default', () => {
    expect(rule('/*').some((line) => line.startsWith('Cache-Control'))).toBe(false);
  });

  it('stays inside Pages’ limits: 100 rules, 2,000 characters a line', () => {
    expect(file.split('\n').filter((line) => /^\S/.test(line)).length).toBeLessThanOrEqual(100);
    for (const line of file.split('\n')) expect(line.length).toBeLessThan(2000);
  });

  it('disables only features browsers recognise (an unknown one logs a console error)', () => {
    expect(PERMISSIONS_POLICY).not.toMatch(/interest-cohort|browsing-topics/);
    for (const entry of PERMISSIONS_POLICY.split(', ')) expect(entry).toMatch(/^[a-z-]+=\(\)$/);
  });
});
