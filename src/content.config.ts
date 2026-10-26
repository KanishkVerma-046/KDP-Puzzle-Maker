import { glob } from 'astro/loaders';
import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { fillKdpValues } from '@lib/kdp';

/*
 * Tool guide copy (CC BY 4.0): one MDX file per tool page, named after its slug
 * (kdp-spine-calculator.mdx for /kdp-spine-calculator). The MDX body is the guide;
 * frontmatter holds the page copy around the tool. KDP numbers never appear typed:
 * MDX imports them from @lib/kdp, frontmatter uses {name} tokens from KDP_VALUES
 * (an unknown token fails the build).
 */
const text = z.string().min(1).transform(fillKdpValues);

const toolGuides = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/tool-guides' }),
  schema: z.object({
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
  }),
});

export const collections = { toolGuides };
