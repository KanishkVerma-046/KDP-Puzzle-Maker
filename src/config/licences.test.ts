import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LICENCES, licenceProblems } from '@config/licences';
import { site } from '@config/site';

describe('licenceProblems', () => {
  it('accepts the statements the site makes', () => {
    for (const text of [
      'The code is on GitHub: the app is AGPL-3.0, the puzzle engines are MIT, and the guides and word lists are CC BY 4.0.',
      '© 2026 Puzzle Book Maker. The app is AGPL-3.0 , the puzzle engines are MIT, and the guides and word lists are CC BY 4.0.',
      'Yes. The site’s code is open source: the app is AGPL-3.0 and the puzzle engines are MIT, so anyone can read how a puzzle is made.',
      'Website app AGPL-3.0 Puzzle engines (src/lib/puzzles) MIT Guides and word lists CC BY 4.0 Puzzles and PDFs you generate Unrestricted',
      'Puzzles you make are free for any use. No attribution is required, and the code is AGPL-3.0.',
      'The fonts embedded in your PDFs are under the SIL Open Font License (OFL), which allows that.',
      'You may reuse the guides and word lists under CC BY 4.0: credit is required for those.',
    ]) {
      expect(licenceProblems(text), text).toEqual([]);
    }
  });

  it('flags a part given the wrong licence', () => {
    expect(licenceProblems('The puzzle engines are AGPL-3.0.')).toHaveLength(1);
    expect(licenceProblems('The site’s code is open source under the MIT licence.')).toHaveLength(1);
    expect(licenceProblems('The guides are CC BY-SA 4.0.')).toHaveLength(1);
    expect(licenceProblems('The word lists are CC BY 3.0.')).toHaveLength(1);
    expect(licenceProblems('The app and the puzzle engines are AGPL-3.0.')).toHaveLength(1);
  });

  it('flags the engines licence described as planned', () => {
    expect(licenceProblems('Puzzle engines: MIT (planned).')).toHaveLength(1);
  });

  it('flags any licence, limit or credit requirement on generated puzzles', () => {
    expect(licenceProblems('Puzzles you generate are CC BY 4.0.')).toHaveLength(1);
    expect(licenceProblems('Generated puzzles are for personal use only.')).toHaveLength(1);
    expect(licenceProblems('Your puzzles are free for non-commercial use.')).toHaveLength(1);
    expect(licenceProblems('Puzzles you make may be sold, but attribution is required.')).toHaveLength(1);
  });

  it('names the statement and the licence it should have', () => {
    expect(licenceProblems('The puzzle engines are GPL-3.0.')[0]).toMatch(/puzzle engines.*GPL-3\.0.*MIT/);
  });
});

describe('licence files', () => {
  it('agree with LICENCES and the owner in site.ts', () => {
    const app = readFileSync('LICENSE', 'utf8');
    expect(app).toMatch(/GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3/);
    expect(LICENCES.app).toBe('AGPL-3.0');

    const engines = readFileSync('src/lib/puzzles/LICENSE', 'utf8');
    expect(engines).toMatch(/^MIT License/);
    expect(LICENCES.engines).toBe('MIT');
    // The copyright holder is the site owner: change both together.
    expect(engines).toMatch(new RegExp(`^Copyright \\(c\\) \\d{4} ${site.owner.name.replace(/[[\]]/g, '\\$&')}$`, 'm'));
  });
});
