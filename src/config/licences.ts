/**
 * The licence of each part of the project, and the check that keeps the site's statements
 * about them true. Puzzles and PDFs people generate have no licence at all: they are free
 * for any use, commercial included, with no credit required.
 *
 * `npm run check:seo` runs `licenceProblems` on the text of every built page, so a page
 * that gives a part another licence (or limits generated puzzles) fails CI. This file has
 * no imports: the check loads it with Node directly.
 */
export const LICENCES = {
  /** The website app: the repo's LICENSE. */
  app: 'AGPL-3.0',
  /** The puzzle engines in src/lib/puzzles: src/lib/puzzles/LICENSE. */
  engines: 'MIT',
  /** Guide and page copy (src/content) and word lists (data/wordlists): LICENSE-CONTENT. */
  content: 'CC BY 4.0',
} as const;

type Part = keyof typeof LICENCES | 'generated';

// Licence names as pages write them. Case-sensitive, so "MIT" never matches "submit".
const LICENCE_NAME =
  /\b(?:A?GPL|LGPL)(?:[- ]?v?\d(?:\.\d)?)?\b|\bMIT\b|\bCC[- ]BY(?:[- ](?:NC|SA|ND))*(?:[- ]\d\.\d)?|\bCC0\b|\bApache(?:[- ]\d\.\d)?|\bBSD\b|\bISC\b|\bOFL\b|\bOpen Font Licen[cs]e/g;

/** The part a stretch of text talks about; the most specific wins. Fonts and icons aren't checked. */
const SUBJECTS: [Part | null, RegExp][] = [
  [null, /\b(?:fonts?|icons?)\b/i],
  ['engines', /\bengines?\b/i],
  ['content', /\bguides?\b|\bword lists?\b/i],
  ['generated', /\b(?:puzzles|pdfs|books)\b.*\b(?:you (?:make|generate|create)|generated)\b|\bgenerated (?:puzzles|pdfs)\b|\byour (?:puzzles|pdfs|books)\b/i],
  ['app', /\bapp\b|\bcode\b|\b(?:web)?site\b|\brepo(?:sitory)?\b/i],
];

const LABEL: Record<Part, string> = {
  app: 'the app is',
  engines: 'the puzzle engines are',
  content: 'the guides and word lists are',
  generated: 'generated puzzles are',
};

/** "AGPL v3", "AGPL-3.0" and "AGPL" → "AGPL-3.0"; "CC-BY" → "CC BY 4.0"; others as written. */
function normalise(name: string): string {
  const compact = name.replace(/[- ]/g, '').toUpperCase();
  if (/^AGPL(?:V?3(?:\.0)?)?$/.test(compact)) return 'AGPL-3.0';
  if (/^CCBY(?:4\.0)?$/.test(compact)) return 'CC BY 4.0';
  return name;
}

/** Limits that contradict "free for any use, no credit required" for generated puzzles. */
const LIMITS = /non-?commercial|personal use only|not for commercial use|(?<!\bno )\battribution (?:is )?required|\bmust (?:credit|attribute)\b/i;

/**
 * Statements in `text` that contradict LICENCES, one message each. Clauses (split at
 * sentence ends, commas, colons, semicolons and line breaks) are read separately; within
 * one, each licence name belongs to the part named before it. Limits on generated puzzles
 * are looked for in whole sentences.
 */
export function licenceProblems(text: string): string[] {
  const problems: string[] = [];
  const flat = text.replace(/\s+(?=\S)/g, (space) => (space.includes('\n') ? '\n' : ' '));
  if (/\bMIT \(planned\)|\bengines? (?:will|are to) be MIT\b/i.test(flat)) {
    problems.push('the puzzle engines are MIT now, not “planned”');
  }
  const subjectOf = (segment: string) => SUBJECTS.find(([, pattern]) => pattern.test(segment));
  for (const sentence of flat.split(/(?<=[.!?])\s+|\n/)) {
    if (subjectOf(sentence)?.[0] === 'generated' && LIMITS.test(sentence)) {
      problems.push(`“${sentence.trim()}”: ${LABEL.generated} free for any use, with no credit required`);
    }
  }
  for (const clause of flat.split(/(?<=[.!?])\s+|[,;:\n]/)) {
    let from = 0;
    for (const match of clause.matchAll(LICENCE_NAME)) {
      const segment = clause.slice(from, match.index);
      from = match.index + match[0].length;
      const part = subjectOf(segment)?.[0];
      if (!part) continue;
      const statement = `“${(segment + match[0]).trim()}”`;
      if (part === 'generated') {
        problems.push(`${statement}: ${LABEL.generated} free for any use, under no licence`);
      } else if (normalise(match[0]) !== LICENCES[part]) {
        problems.push(`${statement}: says ${match[0]}, but ${LABEL[part]} ${LICENCES[part]}`);
      }
    }
  }
  return problems;
}
