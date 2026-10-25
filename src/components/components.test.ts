import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import AdSlot from '@components/AdSlot.astro';
import Breadcrumbs from '@components/Breadcrumbs.astro';
import JsonLd from '@components/JsonLd.astro';

const container = await AstroContainer.create();

const jsonLdOf = (html: string) =>
  JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1]!);

describe('Breadcrumbs', () => {
  it('prepends Home, marks the current page and emits BreadcrumbList JSON-LD', async () => {
    const html = await container.renderToString(Breadcrumbs, {
      props: {
        items: [
          { label: 'KDP calculators', href: '/kdp-calculators' },
          { label: 'Spine width', href: '/kdp-calculators/spine' },
        ],
      },
      request: new Request('https://example.com/kdp-calculators/spine'),
    });
    expect(html).toContain('<a href="/kdp-calculators"');
    expect(html).toMatch(/<span aria-current="page"[^>]*>Spine width<\/span>/);
    const data = jsonLdOf(html);
    expect(data['@type']).toBe('BreadcrumbList');
    expect(data.itemListElement.map((item: { position: number }) => item.position)).toEqual([1, 2, 3]);
    expect(data.itemListElement[0].name).toBe('Home');
    expect(data.itemListElement[2].item).toMatch(/^https?:\/\/[^/]+\/kdp-calculators\/spine$/);
  });
});

describe('JsonLd', () => {
  it('escapes "<" so data cannot close the script element', async () => {
    const html = await container.renderToString(JsonLd, {
      props: { data: { name: '</script><script>alert(1)</script>' } },
    });
    expect(html).not.toContain('</script><script>');
    expect(jsonLdOf(html).name).toBe('</script><script>alert(1)</script>');
  });
});

describe('AdSlot', () => {
  // Ads are off (adsensePublisherId is null) and Vitest runs in dev mode, so the
  // dev placeholder renders; production builds render nothing.
  it('shows a labelled dev placeholder with the reserved height while ads are off', async () => {
    const html = await container.renderToString(AdSlot, { props: { type: 'below-tool' } });
    expect(html).toContain('Ad slot: below-tool (dev only)');
    expect(html).toContain('min-h-[280px]');
    expect(html).toContain('no-print');
  });

  it('limits sidebar slots to wide screens', async () => {
    const html = await container.renderToString(AdSlot, { props: { type: 'sidebar' } });
    expect(html).toContain('hidden w-[300px] shrink-0 xl:block');
    expect(html).toContain('min-h-[600px]');
  });
});
