import type { InkPaperId } from '@lib/kdp';
import type { FrontMatter, PuzzlesPerPage } from './plan';

/*
 * The settings a new book starts from, in one place. The book builder's BookSpec
 * (defaultBookSpec, defaultSection in spec.ts) and the page count planner
 * (src/lib/tools/planner.ts) both read them, so the two plan the same book. Where the
 * default doesn't fit, the largest count that does: defaultSolutionsPerPage (limits.ts).
 */
export const BOOK_DEFAULTS: {
  readonly trim: string;
  readonly paper: InkPaperId;
  readonly frontMatter: Readonly<FrontMatter>;
  readonly startOnRight: boolean;
  readonly perPage: PuzzlesPerPage;
  readonly solutionsPerPage: number;
} = {
  trim: '8.5x11',
  paper: 'black-white',
  frontMatter: { title: true, copyright: true, belongsTo: true, howToPlay: true },
  startOnRight: true,
  perPage: 1,
  solutionsPerPage: 4,
};
