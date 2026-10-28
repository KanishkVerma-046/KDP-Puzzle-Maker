import { describe, expect, it } from 'vitest';
import { contentBox, getTrim } from '@lib/kdp';
import { addPage, createDocument, drawWordSearch, pageSizePt, WORD_SEARCH_STYLES } from '@lib/pdf';
import type { WordSearchDifficulty } from '@lib/puzzles';
import { elementProblems, inspectPdf, loadFontBytes, pdfProblems } from './__tests__/harness';
import { sampleWordSearch } from './__tests__/wordsearch-fixtures';

/*
 * 48 word search pages across the four common trims, large print on and off, answers on
 * and off, grid sizes 10–25 and the three presets. Each page either passes every check
 * (inside its content box, lines ≥ 0.75 pt, text ≥ 7 pt, allowed shades) or returns the
 * documented "doesn't fit" error without drawing. Each trim's PDF is then parsed back.
 */

const TRIMS = ['8.5x11', '8x10', '6x9', '5x8'];
const DIFFICULTIES: WordSearchDifficulty[] = ['easy', 'medium', 'hard'];
const PAGE_COUNT = 120;
const FIXED_DATE = new Date('2026-01-01T00:00:00Z');
const fonts = loadFontBytes();

interface Case {
  seed: number;
  size: number;
  difficulty: WordSearchDifficulty;
  largePrint: boolean;
  mode: 'puzzle' | 'answer';
}

function casesFor(trimIndex: number): Case[] {
  const cases: Case[] = [];
  for (const largePrint of [false, true]) {
    for (const mode of ['puzzle', 'answer'] as const) {
      for (let k = 0; k < 3; k++) {
        const i = trimIndex * 12 + cases.length;
        cases.push({ seed: i + 1, size: 10 + ((i * 5) % 16), difficulty: DIFFICULTIES[i % 3]!, largePrint, mode });
      }
    }
  }
  return cases;
}

describe('word search pages across trims, sizes and options', () => {
  it.each(TRIMS.map((trim, i) => [trim, i] as const))('%s', async (trimId, trimIndex) => {
    const trim = getTrim(trimId);
    const doc = await createDocument({ title: `Word search ${trimId}`, author: 'Test', creationDate: FIXED_DATE, fonts, record: true });
    let drawn = 0;
    const refused: string[] = [];

    for (const c of casesFor(trimIndex)) {
      const result = sampleWordSearch({ seed: c.seed, size: c.size, difficulty: c.difficulty, count: c.size });
      const page = addPage(doc, { trim, bleed: false });
      const box = contentBox({ trim, pageCount: PAGE_COUNT, pageNumber: drawn + 1, bleed: false });
      const label = `${c.size}×${c.size} ${c.difficulty} seed ${c.seed}${c.largePrint ? ' large print' : ''}${c.mode === 'answer' ? ' answers' : ''}`;
      const answerStyle = c.seed % 2 === 0 ? 'line' : 'capsule';
      const fit = drawWordSearch(page, box, result, { ...c, answerStyle, puzzleNumber: c.seed, title: 'Animals' });

      if (!fit.ok) {
        expect(fit.code, label).toBe('doesnt-fit');
        expect(fit.error, label).toMatch(/doesn’t fit.*(or smaller|at most|larger trim size)/);
        expect(page.elements, label).toEqual([]);
        doc.pdf.removePage(doc.pdf.getPageCount() - 1);
        refused.push(label);
        continue;
      }
      drawn++;
      expect(elementProblems(page.elements, box, { largePrint: c.largePrint }), label).toEqual([]);
      const style = c.largePrint ? WORD_SEARCH_STYLES.largePrint : WORD_SEARCH_STYLES.standard;
      expect(fit.layout.letterSize, label).toBeGreaterThanOrEqual(style.minLetterSize);
      const gridFonts = new Set<string>([style.fonts.letters, style.fonts.answerLetters]);
      const letters = page.elements.filter((e) => e.kind === 'text' && gridFonts.has(e.font) && e.text.length === 1 && e.bbox.y >= fit.layout.grid.y - 1);
      expect(letters, label).toHaveLength(c.size * c.size);
    }

    expect(drawn, `pages drawn on ${trimId} (refused: ${refused.join('; ')})`).toBeGreaterThan(0);
    const pdf = await inspectPdf(await doc.save());
    expect(pdfProblems(pdf, Array(drawn).fill(pageSizePt({ trim, bleed: false })))).toEqual([]);
    // 8.5 × 11 in fits every standard grid up to 25 × 25; smaller trims and large print may refuse.
    if (trimId === '8.5x11') expect(refused.filter((r) => !r.includes('large print'))).toEqual([]);
  });
});
