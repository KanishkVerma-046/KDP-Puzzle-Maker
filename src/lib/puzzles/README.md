# Puzzle engines

The word search, sudoku and maze generators behind the site, with their seeded random
number generator. Pure TypeScript with no DOM or Node dependencies: each engine is a
function `generateX({ ...options, seed })` that returns plain data, plus `verifyX(result)`.
The same options and seed always give the same puzzle. How they work: `docs/engines.md`.

## Licence

**This folder (`src/lib/puzzles`) is MIT-licensed**: see [LICENSE](LICENSE). Use the
engines in any project, open or closed, commercial or not, as long as the licence notice
travels with the code.

The rest of the repository is different: the website app is AGPL-3.0 (the
[root LICENSE](../../../LICENSE)), and the guides and word lists are CC BY 4.0. Puzzles
the engines generate carry no licence at all: they are free for any use.

The engines are planned as a standalone npm package; until then, copy this folder.
