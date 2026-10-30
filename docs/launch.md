# Launch checklist

Everything left before and right after launch. Written 30 October 2026 (T18); tick items
off here as they are done. "Claude Code" tasks are code changes in this repo; "Owner"
tasks need your accounts, money, judgement or a real device.

The legal pages (`/privacy`, `/terms`, `/cookies`) and `/about` are drafts that describe
what the site does today. They say nothing on the page about being drafts: have them
reviewed (ideally by someone qualified) before launch, and again before ads go live.

## Before launch

### Owner

- [ ] Choose the brand name and buy the domain. Add it to the Cloudflare Pages project
      `kdp-puzzle-maker` as a custom domain.
- [ ] Fill in the placeholders in `src/config/site.ts`: `owner.name` (also the copyright
      line in `src/lib/puzzles/LICENSE`; a test keeps them equal), `owner.email`, `domain`,
      `governingLaw`. A test fails if the site is indexable while any is still in
      [square brackets].
- [x] Decide on the public-repo audit (T18 report): history rewritten and pushed to a new
      repository (30 October 2026; `docs/decisions.md`).
- [ ] Make the repo public: GitHub, `KanishkVerma-046/KDP-Puzzle-Maker`, Settings, Danger
      Zone, Change visibility. The Contact page's "open an issue" links and the footer's
      licence links only work once it is. Leave `KDP-Puzzle-Maker-archive` private (it still
      holds the old history with the private files); delete it once you no longer need it.
- [ ] Edit everything marked `reviewed: false`, then set it to `true`:
  - Tool guides and FAQs: `src/content/tool-guides/` `word-search-maker.mdx`,
    `sudoku-generator.mdx`, `maze-generator.mdx`, `kdp-spine-calculator.mdx`,
    `kdp-cover-calculator.mdx`, `book-builder.mdx`
  - Guide and hub: `src/content/guides/kdp-trim-sizes.mdx`, `src/content/hubs/kdp-calculators.mdx`
  - Home page: `src/content/pages/home.mdx` (and the section copy in `src/pages/index.astro`)
  - Book front matter: `src/content/book/how-to-play.json`
  - About and legal pages: `src/content/info/` `about.mdx` (rewrite in your own words),
    `contact.mdx`, `privacy.mdx`, `terms.mdx`, `cookies.mdx` (have the last three reviewed)
  - Word lists: `data/wordlists/*.json` (6 lists), and write 50–100 more (product plan §9)
  - Both tiers of `src/lib/puzzles/wordsearch/blocklist.ts`
- [ ] Phone test on the deployed preview: the 500-puzzle book on a real phone. Note the
      device, browser, the seconds for "Making puzzles" and "Building pages", and whether it
      finished or crashed.
- [ ] Publish your own sample book on KDP and order a printed proof (product plan §9). Check it
      against KDP's Print Previewer and on paper.

### Claude Code

- [ ] **T18b** production settings: the domain in `site.url` and `site.author.url`, a
      redirect from the pages.dev address to the domain, Cloudflare Web Analytics (then
      update the Analytics section of `/privacy`), favicons and social images (`og:image`,
      the Organization logo), security and cache headers (`public/_headers`), and
      `ads.txt` scaffolding (empty until AdSense).
- [ ] Flip the switch: `site.indexable = true` (owner's go-ahead). Then check
      `robots.txt`, the sitemap and that no page has `noindex` except 404 and the style guide.
- [ ] Rebuild and deploy; run `check:links` and `check:seo` against the build.

## Right after launch

### Owner

- [ ] Google Search Console: verify the domain (DNS record in Cloudflare), submit
      `/sitemap-index.xml`, and inspect a few URLs to confirm they render without JavaScript.
- [ ] Bing Webmaster Tools: verify (or import from Search Console) and submit the sitemap.
- [ ] Cloudflare Web Analytics: confirm page views are arriving.
- [ ] Launch posts, only once pages show up in search: Show HN, Reddit (KDP and
      self-publishing communities, following each one's self-promotion rules), Product Hunt,
      and KDP YouTubers who review tools.

### Later: AdSense (product plan §7)

- [ ] Apply only after 2–3 months of steady traffic and with 10–15 guides published.
- [ ] Owner: when approved, set `site.adsensePublisherId`, and choose a Google-certified
      consent tool (CMP) for the EEA, the UK and Switzerland.
- [ ] Claude Code: load the ad script only after consent (the hook in `BaseLayout.astro`),
      fill in `ads.txt`, and rewrite the Advertising section of `/privacy` and the "When ads
      are added" section of `/cookies` (both marked `TODO(owner, AdSense)`), with a new
      "Last updated" date. Owner reviews the wording.
