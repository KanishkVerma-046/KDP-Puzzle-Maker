# Contributing

Thanks for helping. Bug reports, word lists, guides and code are all welcome.

## Setup

1. Install Node.js 24 LTS (see `.nvmrc`).
2. `npm install`
3. `npm run dev` to start the site, `npm run test:watch` while working on engines.

Before opening a pull request, make sure these pass (CI runs them too):

```sh
npm run check
npm test
npm run build
```

Agent skills are optional and not in Git: `.agents/` is gitignored, and `skills-lock.json`
records each skill's source. Once they are installed in `.agents/skills/`, Claude Code reads
them through junctions in `.claude/skills/` (also gitignored). On Windows, create
`.claude\skills` and run in PowerShell:

```powershell
Get-ChildItem .agents\skills -Directory | % { cmd /c mklink /J ".claude\skills\$($_.Name)" $_.FullName }
```

## Ground rules

- **The site is fully static.** No backend, database, accounts, analytics SDKs that need
  secrets, or server calls during generation.
- **No AI in puzzle generation.** Puzzles come from algorithms using the shared seeded RNG.
  The same seed must always produce identical output, so never use `Math.random()` in
  engine code.
- **Puzzle engines (`src/lib/puzzles`) have no DOM dependencies.** They run in Web Workers
  and will be published separately under MIT, so keep them self-contained.
- **Every engine change needs tests.** Puzzles must be checked for correctness (unique
  sudoku solutions, solvable mazes, all words placed) and for determinism.
- **Content works without JavaScript.** Guides, FAQs and headings are static HTML.
  JavaScript is only for the interactive tools.
- **Accessibility matters:** semantic HTML, keyboard support, visible focus, AA contrast.

## Contributing content

- Word lists go in `data/wordlists` and are licensed CC BY 4.0. Write your own lists;
  don't copy them from other sites.
- Guides go in `src/content` and are also CC BY 4.0.

## Licensing of contributions

By contributing you agree that your code is licensed under AGPL-3.0 (and MIT for code in
`src/lib/puzzles`), and your word lists and guide content under CC BY 4.0.
