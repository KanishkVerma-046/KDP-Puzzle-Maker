# KDP Puzzle Maker

A free, open-source website that builds print-ready puzzle book interiors (word search,
sudoku, mazes) for Amazon KDP. No accounts, no paywall, no AI: every puzzle comes from a
seeded algorithm and is generated in your browser.

> **Status:** pre-launch. The puzzle makers, the book builder and the KDP calculators work;
> the site stays out of search results until launch.

## The puzzles you generate are yours

Puzzles and PDFs you generate are free to use for **any purpose, including commercial use**:
KDP books, Etsy printables, classroom materials, client work. No attribution is required
(a mention is appreciated). Puzzles are random and not guaranteed to be exclusive. You are
responsible for meeting KDP's guidelines. The tool is provided as is, so always check a
printed proof copy before publishing.

## Stack

- [Astro](https://astro.build) (static output) + [Tailwind CSS 4](https://tailwindcss.com) + TypeScript (strict)
- [Vitest](https://vitest.dev) for tests
- [pdf-lib](https://pdf-lib.js.org) for vector PDFs with embedded SIL OFL fonts
- Hosted on Cloudflare Pages. No backend, database or secrets.

## Getting started

Requires Node.js 24 LTS (see `.nvmrc`; Astro needs at least 22.23.4).

```sh
npm install
npm run dev
```

| Command              | What it does                                  |
| :------------------- | :-------------------------------------------- |
| `npm run dev`        | Start the dev server at `localhost:4321`      |
| `npm run build`      | Build the static site to `./dist/`            |
| `npm run preview`    | Preview the production build locally          |
| `npm run check`      | Type-check `.astro` and `.ts` files           |
| `npm test`           | Run the test suite once                       |
| `npm run test:watch` | Run tests in watch mode                       |

## Running your own copy

Edit `src/config/site.ts`: set your site name, the owner details, `PAGES_DEV_URL` (your
Pages project's address) and `domain` (the site's URL follows it), and your own
`adsensePublisherId` (ads stay off while it is `null`).

## Licenses

| Part | License |
| :--- | :------ |
| Website app (this repo) | [AGPL-3.0](LICENSE) |
| Puzzle engines (`src/lib/puzzles`, an npm package later) | [MIT](src/lib/puzzles/LICENSE) |
| Word lists (`data/wordlists`) and guide content (`src/content`) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Puzzles and PDFs you generate | Unrestricted, yours to use and sell |

The full terms for generated puzzles, and the site's privacy and cookie policies, are on the
site: `/terms`, `/privacy` and `/cookies`.

### Third-party assets

- Icons: a few icons from [Lucide](https://lucide.dev) (ISC licence, © Lucide Icons and
  Contributors), copied into `src/components/ui/Icon.tsx`.
- Fonts: [Geist and Geist Mono](https://github.com/vercel/geist-font) and
  [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/) (SIL Open Font
  Licence 1.1), in `src/assets/fonts/` and `src/assets/fonts-pdf/`, each with its `OFL.txt`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Trademarks

Not affiliated with or endorsed by Amazon. Kindle Direct Publishing and KDP are trademarks of
Amazon.com, Inc. or its affiliates.
