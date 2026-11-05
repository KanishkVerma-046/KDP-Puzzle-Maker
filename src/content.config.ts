import { glob } from 'astro/loaders';
import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { navLink } from '@config/nav';
import { FEATURE_CONDITIONS, featureCondition } from '@config/site';
import { fillKdpValues, nbspUnits } from '@lib/kdp';

/*
 * Tool guide copy (CC BY 4.0): one MDX file per tool page, named after its slug
 * (kdp-spine-calculator.mdx for /kdp-spine-calculator). The MDX body is the guide;
 * frontmatter holds the page copy around the tool. KDP numbers never appear typed:
 * MDX imports them from @lib/kdp, frontmatter uses {name} tokens from KDP_VALUES
 * (an unknown token fails the build). Values and units get no-break spaces (nbspUnits),
 * like the MDX body (the unitSpaces plugin).
 */
const text = z.string().min(1).transform((value) => nbspUnits(fillKdpValues(value)));

const toolGuideSchema = z.object({
  /** The H1. */
  title: text,
  /** The <title>, before the site name. */
  metaTitle: text,
  /** Meta description: aim for 150–160 characters. */
  description: text.pipe(z.string().max(160)),
  /** One or two sentences under the H1 (plain text). */
  intro: text,
  /** Answers are trusted HTML (links, lists); also used for FAQPage JSON-LD. */
  faq: z.array(z.object({ question: text, answer: text })).min(1),
  /** True once the owner has edited the copy (needed before applying for AdSense). */
  reviewed: z.boolean(),
});

const toolGuides = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/tool-guides' }),
  schema: toolGuideSchema,
});

/*
 * Guides (CC BY 4.0), rendered with GuideLayout: one MDX file per guide, named after its
 * slug. Same frontmatter pattern as tool guides, plus dates and related links. The body
 * is the article; H2s become the table of contents. Hubs (the /kdp-calculators page) use
 * the same frontmatter and layout but are their own collection, so the /guides index
 * lists guides only.
 */
const guideSchema = z.object({
  /** The H1, and the Article headline. */
  title: text,
  /** The <title>, before the site name. */
  metaTitle: text,
  /** Meta description: aim for 150–160 characters. */
  description: text.pipe(z.string().max(160)),
  /** One or two sentences under the H1 (plain text). */
  intro: text,
  /** Answers are trusted HTML; also used for FAQPage JSON-LD. Leave out for no FAQ. */
  faq: z.array(z.object({ question: text, answer: text })).default([]),
  /** Hrefs of related tools and guides from src/config/nav.ts, in display order. */
  related: z
    .array(z.string())
    .default([])
    .superRefine((hrefs, ctx) => {
      for (const href of hrefs) {
        try {
          navLink(href);
        } catch (error) {
          ctx.addIssue({ code: 'custom', message: (error as Error).message });
        }
      }
    }),
  /** YYYY-MM-DD. */
  published: z.coerce.date(),
  /** YYYY-MM-DD, shown as "Last updated". */
  updated: z.coerce.date(),
  /** True once the owner has edited the copy (needed before applying for AdSense). */
  reviewed: z.boolean(),
});

const guides = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/guides' }),
  schema: guideSchema,
});

const hubs = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/hubs' }),
  schema: guideSchema,
});

/*
 * Printable pages (T19–T22: /christmas-word-search, …): free puzzle PDFs to download, from
 * the printable sets in src/content/printables (src/lib/printables). The same frontmatter as
 * a guide, plus the sets the page offers (in order), the heading over their cards, and the
 * calls to action: make your own in a maker, and (optional) build a book for KDP. The body is
 * the guide. Nested files (printable-pages/printable-sudoku/easy.mdx) have nested ids.
 */
const cta = z.object({ title: text, text, label: text, href: z.string().startsWith('/') });
const printablePages = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/printable-pages' }),
  schema: guideSchema.extend({
    /** Printable set ids (src/content/printables/<id>.json), in display order. */
    sets: z.array(z.string()).min(1),
    /** The H2 over the cards. */
    setsTitle: text,
    /** One or two sentences under it. */
    setsIntro: text,
    makeYourOwn: cta,
    /** The call to the book builder; pages without one leave it out (T20's level pages). */
    sellers: cta.optional(),
  }),
});

/*
 * Copy for pages that are neither tools nor guides (the home page, T16b): the same
 * frontmatter as a tool guide; the page lays the body sections out itself.
 */
const pages = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/pages' }),
  schema: toolGuideSchema,
});

/*
 * The site's own pages (T18): About, Contact, Privacy, Terms and Cookies, rendered with
 * PageLayout. One MDX file each, named after its slug; the body is the page. Each starts as
 * a draft for the owner to rewrite (legal pages: to have reviewed), so `reviewed` stays
 * false until then.
 */
const info = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/info' }),
  schema: z.object({
    /** The H1. */
    title: text,
    /** The <title>, before the site name. */
    metaTitle: text,
    /** Meta description: 120–160 characters (check:seo). */
    description: text.pipe(z.string().max(160)),
    /** One or two sentences under the H1 (plain text). */
    intro: text,
    /**
     * The page's main points (trusted HTML: links), in an "In short" box above the body. Leave
     * out for none. A point given as `{ text, when }` shows only while that site feature is on
     * (`analytics`, `ads`) or off (`no-analytics`, `no-ads`), as `<SiteFeature>` does in the body.
     */
    summary: z
      .array(z.union([text, z.object({ text, when: z.enum(FEATURE_CONDITIONS) })]))
      .default([])
      .transform((points) =>
        points.flatMap((point) => (typeof point === 'string' ? [point] : featureCondition(point.when) ? [point.text] : [])),
      ),
    /** YYYY-MM-DD, shown as "Last updated". */
    updated: z.coerce.date(),
    /** True once the owner has edited the copy (legal pages: once reviewed). */
    reviewed: z.boolean(),
  }),
});

export const collections = { toolGuides, guides, hubs, printablePages, pages, info };
