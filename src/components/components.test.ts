import { getContainerRenderer as preactRenderer } from '@astrojs/preact/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';
import AdSlot from '@components/AdSlot.astro';
import Breadcrumbs from '@components/Breadcrumbs.astro';
import FAQ from '@components/FAQ.astro';
import FeedbackForm from '@components/FeedbackForm.astro';
import JsonLd from '@components/JsonLd.astro';
import ToolLayout from '@layouts/ToolLayout.astro';

// The Preact renderer is needed because Astro components render Preact ones (icons).
const container = await AstroContainer.create({ renderers: await loadRenderers([preactRenderer()]) });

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

describe('FAQ', () => {
  const items = [
    { question: 'Can I sell the puzzles?', answer: '<p>Yes, <strong>including</strong> on KDP.</p>' },
    { question: 'Is it free?', answer: '<p>Yes.</p>' },
  ];

  it('renders each item as details/summary with the answer as HTML', async () => {
    const html = await container.renderToString(FAQ, { props: { items } });
    expect(html.match(/<details/g)).toHaveLength(2);
    expect(html).toMatch(/<summary[^>]*>\s*<span>Can I sell the puzzles\?<\/span>/);
    expect(html).toContain('<strong>including</strong>');
  });

  it('emits FAQPage JSON-LD from the same items', async () => {
    const html = await container.renderToString(FAQ, { props: { items } });
    const data = jsonLdOf(html);
    expect(data['@type']).toBe('FAQPage');
    expect(data.mainEntity).toEqual([
      {
        '@type': 'Question',
        name: 'Can I sell the puzzles?',
        acceptedAnswer: { '@type': 'Answer', text: '<p>Yes, <strong>including</strong> on KDP.</p>' },
      },
      { '@type': 'Question', name: 'Is it free?', acceptedAnswer: { '@type': 'Answer', text: '<p>Yes.</p>' } },
    ]);
  });
});

describe('ToolLayout', () => {
  const marker = (name: string) => `<p data-test="${name}">${name}</p>`;
  const slots = Object.fromEntries(
    ['intro', 'settings', 'actions', 'preview', 'guide', 'related', 'faq'].map((name) => [name, marker(name)]),
  );
  const render = () =>
    container.renderToString(ToolLayout, {
      props: {
        title: 'Word search maker',
        description: 'Make a word search.',
        breadcrumbs: [{ label: 'Word search', href: '/word-search-maker' }],
      },
      slots,
      request: new Request('https://example.com/word-search-maker'),
    });

  it('puts every part in the fixed order', async () => {
    const html = await render();
    const order = [
      '<nav aria-label="Breadcrumb"',
      '<h1',
      'data-test="intro"',
      'data-test="settings"',
      'data-test="actions"',
      'data-test="preview"',
      'data-ad-slot="below-tool"',
      'data-test="guide"',
      'data-test="related"',
      'data-test="faq"',
      'data-ad-slot="sidebar"',
    ].map((needle) => {
      const at = html.indexOf(needle);
      expect(at, needle).toBeGreaterThan(-1);
      return at;
    });
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('has nothing between the settings and the actions but the panel close', async () => {
    const html = await render();
    const between = html.slice(html.indexOf('data-test="settings"'), html.indexOf('data-test="actions"'));
    expect(between).not.toContain('ad-slot');
    expect(between).not.toMatch(/<(section|aside|slot)/);
  });
});

describe('FeedbackForm', () => {
  it('asks Google for nothing until the button is pressed, and keeps a plain link', async () => {
    const html = await container.renderToString(FeedbackForm);
    // The frame only exists inside <template>, which loads nothing.
    expect(html.replace(/<template[\s\S]*?<\/template>/g, '')).not.toContain('<iframe');
    expect(html).toMatch(/<template[^>]*>\s*<iframe[^>]*title="Feedback form/);
    expect(html).toContain('may set cookies');
    expect(html).toMatch(/<button[^>]*type="button"[\s\S]*Load the feedback form/);
    expect(html).toMatch(/<a href="https:\/\/docs\.google\.com\/forms\/[^"]+\/viewform"/);
  });
});
