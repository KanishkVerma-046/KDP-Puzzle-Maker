import { mazeLevelPatch } from '@lib/tools/builder';
import type { MazeAudience, MazeDifficulty } from '@lib/puzzles/maze/presets';
import { mazeRings } from '@lib/puzzles/maze/presets';
import { batch, computed, signal } from '@preact/signals';
import { isAbort, toolError, type ToolError } from '@components/generator/errors';
import { exportBookPdf, prefetchPdf, readBookFont, saveFile } from '@components/generator/pdf-download';
import { randomSeed } from '@components/generator/random-seed';
import { STORAGE_KEYS } from '@config/storage';
import type { BookExportProgress } from '@lib/book/export';
import { bookFileName, bookThemeIds } from '@lib/book/export';
import { planJobs } from '@lib/book/jobs';
import { popTake, puzzleFingerprint, pushTake, replacedEntry } from '@lib/book/replace';
import { clueTemplate } from '@lib/clues';
import { isShapeId } from '@lib/puzzles/wordsearch/shapes';
import { applyImport, refitImport, undoBlocked, undoImport as withoutImport, type ImportPlan } from '@lib/book/import';
import { layoutBook, type BookIssue, type BookLayout } from '@lib/book/layout';
import type { PageStyle } from '@lib/book/page-style';
import { bookLimits, type BookLimits } from '@lib/book/limits';
import { preflightBook } from '@lib/book/preflight';
import { bookPreset, presetFromSearch, type BookPreset } from '@lib/book/presets';
import type { WordLists } from '@lib/book/sections';
import { BOOK_LIMITS, parseSpec, serializeSpec, type BookSpec, type ScrambleSectionSpec, type SectionSpec, type WordSource } from '@lib/book/spec';
import {
  addSection as withAddedSection,
  autoFit,
  bookAnnouncement,
  issuesByField,
  issueTarget,
  moveSection as withMovedSection,
  rerollSection as withRerolledSection,
  sampleBook,
  sectionId,
  settingsFileName,
} from '@lib/tools/builder';
import type { WordListInfo } from '@lib/wordlists';
import { registerSellerFont, SELLER_FONT_MAX_BYTES, SELLER_FONT_NAME_MAX, type SellerFontData } from '@lib/pdf/seller-font';
import type { PuzzleKind } from '@lib/workers/protocol';
import { createCrosswordCheck } from './crossword-check';
import { createShapeCheck } from './shape-check';

/*
 * State for the book builder island: one instance per page. The spec is the book; every
 * change lays it out again after a short pause (LAYOUT_DELAY_MS), then auto-fit brings any
 * setting the change pushed outside what fits back inside it (announced). Word lists load
 * one at a time as sections use them. The draft autosaves to localStorage (a per-visitor
 * convenience: it may be unavailable). Logic lives in @lib/tools/builder and @lib/book.
 */

export const LAYOUT_DELAY_MS = 200;
/** How long "Section removed. Undo" stays. */
export const UNDO_MS = 10_000;
/** The page count's live region speaks at most this often. */
const ANNOUNCE_EVERY_MS = 3000;
const DRAFT_KEY = STORAGE_KEYS.bookDraft;
const SAVE_DELAY_MS = 500;

const spec = signal<BookSpec>(sampleBook());
const lists = signal<WordLists>({});
const themeList = signal<WordListInfo[]>([]);
/** Theme lists still loading: their "missing" issues wait. */
const loadingThemes = signal<ReadonlySet<string>>(new Set());
const layout = signal<BookLayout | null>(null);
const limits = signal<BookLimits | null>(null);

/** A change is waiting for its layout (the summary and options may lag behind it). */
const pending = signal(false);
/** Polite messages: list changes, auto-fit, settings files, export. */
const status = signal('');
/** The page count and issue summary, at most every ANNOUNCE_EVERY_MS. */
const pageStatus = signal('');
/** The id to focus after the next render (see BookBuilder). */
const pendingFocus = signal<string | null>(null);
/** A removed section, for Undo. */
const removed = signal<{ section: SectionSpec; index: number } | null>(null);
/**
 * The last word import (R10): the book before it and as it left it, for "Undo import".
 * `expired` once the visitor has changed what it made, so undo never discards their work.
 */
const imported = signal<{ words: number; before: BookSpec; applied: BookSpec; expired: boolean } | null>(null);
/** The words a section used before its source changed, so switching back restores them. */
export const previousWords = new Map<string, Partial<Record<WordSource['source'], WordSource>>>();
/** Shown under the settings file buttons: a file waiting for "Replace book", or why one was refused. */
const loadedFile = signal<{ name: string; spec: BookSpec } | null>(null);
const fileError = signal<ToolError | null>(null);
/** The draft came back from this browser's storage. */
const restored = signal(false);
/** "Start over" is waiting for its confirm. */
const confirmReset = signal(false);
/** A preset from the link (?preset=) waiting for "Use this book", because the visitor has a draft of their own. */
const pendingPreset = signal<BookPreset | null>(null);
/** The copyright preview's {year}: the build's on the first render (so hydration matches), then the visitor's. */
const year = signal(new Date().getUTCFullYear());

/** Fields showing something that isn't a valid value, by field id: the message to fix it. */
const invalid = signal<ReadonlyMap<string, string>>(new Map());
/** Goes up when the whole book is replaced, so its fields start again from the new values. */
const version = signal(0);

function setInvalid(id: string, message: string | null): void {
  const now = invalid.peek();
  if ((now.get(id) ?? null) === message) return;
  const next = new Map(now);
  if (message === null) next.delete(id);
  else next.set(id, message);
  invalid.value = next;
}

/** Fonts chosen this visit, by file name: in memory only, never stored (R14). */
const fonts = new Map<string, { data: SellerFontData; bytes: ArrayBuffer }>();
const fontBusy = signal(false);
const fontError = signal<string | null>(null);
/** The read font of the book's `titleFont`, if it has been chosen this visit. */
const fontOf = (current: BookSpec) => (current.titleFont ? fonts.get(current.titleFont) : undefined);
/** What auto-fit made of each spec it changed: an export waiting for a check carries on through it. */
const autoFitted = new WeakMap<BookSpec, BookSpec>();
/** Whether the crosswords now being made follow an edit, so auto-fit runs when they arrive. */
let fitCrosswords = false;
/** Crosswords, made ahead of the export (R31). */
const crosswordCheck = createCrosswordCheck({ onDone: () => run(fitCrosswords) });
const layoutContext = (current: BookSpec) => {
  const font = fontOf(current);
  return { wordLists: lists.value, crosswords: crosswordCheck.lookup, ...(font && { face: font.data.id }) };
};

const exporting = signal(false);
const progress = signal<BookExportProgress | null>(null);
const exportError = signal<ToolError | null>(null);
let controller: AbortController | null = null;

const report = computed(() => (layout.value ? preflightBook(layout.value) : null));

/** Shaped word searches, made ahead of the export (R18). */
const shapeCheck = createShapeCheck({
  lists,
  onDone: () => layout.value && !pending.peek() && announcePages(preflightBook(layout.peek()!)),
});

/** Issues the page shows: none about lists that are still loading. */
const issues = computed<BookIssue[]>(() => {
  const all = [...(layout.value?.issues ?? []), ...shapeCheck.issues.value];
  return loadingThemes.value.size === 0 ? all : all.filter((i) => i.code !== 'word-list-missing');
});
const blocking = computed(() => issues.value.filter((i) => i.severity === 'error'));
const warnings = computed(() => issues.value.filter((i) => i.severity !== 'error'));
const byField = computed(() => (layout.value ? issuesByField(issues.value, layout.value.spec) : new Map<string, BookIssue[]>()));

/** The messages for a field's error: its blocking issues. */
export function fieldError(id: string): string | undefined {
  const found = byField.value.get(id)?.filter((i) => i.severity === 'error');
  return found && found.length > 0 ? found.map((i) => i.message).join(' ') : undefined;
}

let layoutTimer: ReturnType<typeof setTimeout> | undefined;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let announceTimer: ReturnType<typeof setTimeout> | undefined;
let lastAnnounced = 0;
let started = false;

/** Lays the book out now, with the lists loaded so far. */
function relayout(spec: BookSpec): BookLayout {
  const next = layoutBook(spec, layoutContext(spec));
  batch(() => {
    layout.value = next;
    limits.value = bookLimits(next, { wordLists: lists.value });
  });
  return next;
}

function limitsWithoutDividers(current: BookSpec): BookLimits {
  const context = layoutContext(current);
  return bookLimits(layoutBook({ ...current, dividerPages: undefined }, context), context);
}

/** Starts loading the theme lists the spec uses that aren't loaded yet; lays out again as each arrives. */
function loadLists(current: BookSpec): void {
  const known = new Set(themeList.value.map((t) => t.id));
  const wanted = bookThemeIds(current).filter((id) => known.has(id) && !(id in lists.value) && !loadingThemes.value.has(id));
  if (wanted.length === 0) return;
  loadingThemes.value = new Set([...loadingThemes.value, ...wanted]);
  for (const id of wanted) {
    import('@lib/wordlists/load')
      .then(({ loadWordList }) => loadWordList(id))
      .then((list) => {
        lists.value = { ...lists.value, [id]: list };
      })
      .catch((error: unknown) => console.warn(`[book] word list ${id} failed to load:`, error))
      .finally(() => {
        const left = new Set(loadingThemes.value);
        left.delete(id);
        loadingThemes.value = left;
        run(false);
      });
  }
}

/** Lays the book out; after a change, auto-fit runs too (a few passes: a smaller count changes the pages, and so the gutter). */
function run(fit: boolean): void {
  clearTimeout(layoutTimer);
  fitCrosswords = fit;
  let current = spec.value;
  loadLists(current);
  let next = relayout(current);
  const said: string[] = [];
  for (let pass = 0; fit && pass < 3; pass++) {
    // Section title pages never change a setting: auto-fit works as on the book without them,
    // and what their extra pages push out is the layout's issue to show.
    const { spec: fitted, changes } = autoFit(current, current.dividerPages ? limitsWithoutDividers(current) : limits.value!);
    if (changes.length === 0) break;
    said.push(...changes);
    current = fitted;
    next = relayout(current);
  }
  const last = imported.peek();
  const unfitted = spec.peek();
  batch(() => {
    if (current !== unfitted && last && !last.expired) imported.value = { ...last, applied: refitImport(last.before, last.applied, unfitted, current) };
    if (current !== spec.value) {
      autoFitted.set(spec.value, current);
      spec.value = current;
    }
    pending.value = false;
    if (said.length > 0) status.value = said.join(' ');
  });
  crosswordCheck.update(next.spec);
  // Announces the pages itself once the shaped puzzles are checked (at once when there are none).
  shapeCheck.update(next);
}

function announcePages(current: ReturnType<typeof preflightBook>): void {
  clearTimeout(announceTimer);
  const wait = ANNOUNCE_EVERY_MS - (Date.now() - lastAnnounced);
  const say = () => {
    // A field with no valid value blocks export: don't say the book is ready.
    if (invalid.peek().size > 0 || shapeCheck.checking.peek() || crosswordCheck.checking.peek()) return;
    const unfit = shapeCheck.issues.peek().filter((i) => i.severity === 'error');
    lastAnnounced = Date.now();
    pageStatus.value = bookAnnouncement({ ...current, issues: { ...current.issues, blocking: [...current.issues.blocking, ...unfit] } });
  };
  if (wait <= 0) say();
  else announceTimer = setTimeout(say, wait);
}

/** Opens a preset as the book (it then saves as the draft, like any change). */
function usePreset(preset: BookPreset): void {
  clearTimeout(layoutTimer);
  batch(() => {
    imported.value = null;
    spec.value = preset.spec;
    version.value++;
    restored.value = false;
    exportError.value = null;
  });
  saveDraft();
  run(false);
  status.value = `Opened ${preset.name}. Change anything you like.`;
}

function saveDraft(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(DRAFT_KEY, serializeSpec(spec.value));
    } catch {
      // Storage full or blocked: the draft is a convenience.
    }
  }, SAVE_DELAY_MS);
}

/** Replaces the spec. Every change lays out again after the pause and saves the draft. */
function setSpec(next: BookSpec): void {
  if (next === spec.value) return;
  batch(() => {
    spec.value = next;
    pending.value = true;
    exportError.value = null;
  });
  const last = imported.peek();
  if (last && !last.expired && undoBlocked(next, last.before, last.applied)) imported.value = { ...last, expired: true };
  saveDraft();
  clearTimeout(layoutTimer);
  layoutTimer = setTimeout(() => run(true), LAYOUT_DELAY_MS);
}

const update = (patch: Partial<BookSpec>) => setSpec({ ...spec.value, ...patch });

function updateSection(id: string, patch: Partial<SectionSpec>): void {
  setSpec({ ...spec.value, sections: spec.value.sections.map((s) => (s.id === id ? ({ ...s, ...patch } as SectionSpec) : s)) });
}

/** Section title pages on or off; off, the field leaves the book (older books stay as they were). */
/** 'none' leaves the field out, so the book is exactly the one without a style. */
function setPageStyle(style: PageStyle | 'none'): void {
  const { pageStyle: _, ...rest } = spec.value;
  setSpec(style === 'none' ? rest : { ...rest, pageStyle: style });
}

function setDividerPages(on: boolean): void {
  const { dividerPages: _, ...rest } = spec.value;
  setSpec(on ? { ...rest, dividerPages: true } : rest);
}

/** The line on a section's title page; empty, the field leaves the section. */
function setDividerLine(id: string, line: string): void {
  setSpec({
    ...spec.value,
    sections: spec.value.sections.map((s) => {
      if (s.id !== id) return s;
      const { dividerLine: _, ...rest } = s;
      return (line ? { ...rest, dividerLine: line } : rest) as SectionSpec;
    }),
  });
}

/** What a section's clue box held when clue mode was last switched off, to bring it back. */
const keptClues = new Map<string, string[]>();

/** A word scramble section's hint. The clue box starts with a line for each word, and is kept when the hint changes. */
function setScrambleHint(id: string, hint: ScrambleSectionSpec['hint']): void {
  setSpec({
    ...spec.value,
    sections: spec.value.sections.map((s) => {
      if (s.id !== id || s.type !== 'scramble') return s;
      if (hint !== 'clue' || s.clues) return { ...s, hint };
      const words = s.words.source === 'custom' ? s.words.list : [];
      return { ...s, hint, ...(words.length > 0 && { clues: clueTemplate(words, []).map((line) => line.trim()) }) };
    }),
  });
}

/** Clue mode for a word search section with its own list: on (a "word: " line for each word) or off. */
function setClueMode(id: string, on: boolean): void {
  setSpec({
    ...spec.value,
    sections: spec.value.sections.map((s) => {
      if (s.id !== id || s.type !== 'wordsearch') return s;
      const { clues, ...rest } = s;
      if (!on) {
        if (clues) keptClues.set(id, clues);
        return rest;
      }
      const words = s.words.source === 'custom' ? s.words.list : [];
      return { ...rest, clues: clueTemplate(words, keptClues.get(id) ?? []).map((line) => line.trim()) };
    }),
  });
}

/** The seller agrees these words are left out of the puzzles they don't cross into. */
function leaveOut(id: string, words: readonly string[]): void {
  setSpec({
    ...spec.value,
    sections: spec.value.sections.map((s) => (s.id === id && s.type === 'crossword' ? { ...s, leftOut: [...new Set([...(s.leftOut ?? []), ...words])] } : s)),
  });
}

/** A section's clue lines; clue mode stays on however few there are. */
const setClues = (id: string, lines: string[]): void => updateSection(id, { clues: lines } as Partial<SectionSpec>);

/** A word search section's hidden messages; none, the field leaves the section. */
function setMessages(id: string, lines: string[]): void {
  setSpec({
    ...spec.value,
    sections: spec.value.sections.map((s) => {
      if (s.id !== id || s.type !== 'wordsearch') return s;
      const { messages: _, ...rest } = s;
      return lines.length > 0 ? { ...rest, messages: lines } : rest;
    }),
  });
}

/** A maze section's new audience or level, sized for the room it then has. */
function setMazeLevel(id: string, audience: MazeAudience, difficulty: MazeDifficulty): void {
  const current = spec.peek();
  updateSection(id, mazeLevelPatch(current, current.sections.findIndex((s) => s.id === id), audience, difficulty, layoutContext(current)) as Partial<SectionSpec>);
}

/** The rings each section last had, with the level they went with: they come back with the circle. */
const keptRings = new Map<string, { level: string; rings: number }>();

/** A maze section's cells; '' is squares, and leaves the section without the field. */
function setCellStyle(id: string, style: string): void {
  setSpec({
    ...spec.value,
    sections: spec.value.sections.map((s) => {
      if (s.id !== id || s.type !== 'maze') return s;
      const { cellStyle: _, rings, ...rest } = s;
      const level = `${s.audience} ${s.difficulty}`;
      if (rings !== undefined) keptRings.set(id, { level, rings });
      if (style === 'hex') return { ...rest, cellStyle: style };
      if (style !== 'circle') return rest;
      const kept = keptRings.get(id);
      return { ...rest, cellStyle: style, rings: kept?.level === level ? kept.rings : mazeRings[s.audience][s.difficulty] };
    }),
  });
}

/** A word search's or maze's shape; '' is the plain grid, and leaves the section without the field. */
function setShape(id: string, shape: string): void {
  setSpec({
    ...spec.value,
    sections: spec.value.sections.map((s) => {
      if (s.id !== id || (s.type !== 'wordsearch' && s.type !== 'maze')) return s;
      const { shape: _, ...rest } = s;
      return isShapeId(shape) ? { ...rest, shape } : rest;
    }),
  });
}

/** A font choice or removal: laid out at once, changing no other setting. */
function setTitleFont(name: string | null): void {
  if (pending.peek()) run(true);
  const { titleFont: _, ...rest } = spec.peek();
  setSpec(name === null ? rest : { ...rest, titleFont: name });
  run(false);
}

/** Changes one section's replaced puzzles, if the book still makes the puzzle they are for; lays out at once. */
function changePuzzle(id: string, puzzle: number, of: string, change: (section: SectionSpec) => SectionSpec | null): boolean {
  if (pending.peek()) run(true);
  const current = layout.peek();
  if (!current) return false;
  const jobs = planJobs(current, { wordLists: lists.peek() });
  const s = current.spec.sections.findIndex((section) => section.id === id);
  const section = current.spec.sections[s];
  if (!section || puzzle > section.count || puzzleFingerprint(jobs, jobs.sections[s]!.first + puzzle - 1) !== of) return false;
  const next = change(spec.peek().sections.find((x) => x.id === id)!);
  if (!next) return false;
  setSpec({ ...spec.peek(), sections: spec.peek().sections.map((x) => (x.id === id ? next : x)) });
  run(true);
  return true;
}

const sectionName = (s: SectionSpec, index: number) => `Section ${index + 1} (${s.title})`;

let undoTimer: ReturnType<typeof setTimeout> | undefined;

/** Ends the Undo offer. Focus inside it moves to the nearest section (or the add buttons). */
function dismissUndo(): void {
  clearTimeout(undoTimer);
  const gone = removed.value;
  if (!gone) return;
  removed.value = null;
  if (document.activeElement?.closest('[data-undo]')) {
    const list = spec.value.sections;
    const neighbour = list[Math.min(gone.index, list.length - 1)];
    pendingFocus.value = neighbour ? sectionId(neighbour.id) : 'builder-add-wordsearch';
  }
}

/** Restarts the Undo countdown; it waits while the notice has focus or the pointer (see UndoNotice). */
function armUndo(): void {
  clearTimeout(undoTimer);
  undoTimer = setTimeout(dismissUndo, UNDO_MS);
}

export const state = {
  spec,
  lists,
  themeList,
  loadingThemes,
  layout,
  limits,
  report,
  issues,
  blocking,
  warnings,
  pending,
  checking: computed(() => shapeCheck.checking.value || crosswordCheck.checking.value),
  status,
  pageStatus,
  pendingFocus,
  removed,
  imported,
  loadedFile,
  fileError,
  restored,
  confirmReset,
  pendingPreset,
  year,
  exporting,
  progress,
  exportError,
  update,
  updateSection,
  setDividerPages,
  setPageStyle,
  setDividerLine,
  setMessages,
  setClueMode,
  setScrambleHint,
  setClues,
  leaveOut,
  setShape,
  setCellStyle,
  setMazeLevel,
  fontBusy,
  fontError,
  /** The loaded font the book uses, or null (none, or not chosen again yet). Reads signals: rerenders follow. */
  bookFont: (): SellerFontData | null => (layout.value?.face ? (fontOf(spec.value)?.data ?? null) : null),

  /** The seller's own font for titles and headings. Never leaves the device. */
  async chooseFont(file: File): Promise<void> {
    if (fontBusy.value || exporting.value) return;
    fontError.value = null;
    if (file.size > SELLER_FONT_MAX_BYTES) {
      fontError.value = `“${file.name}” is too large: font files up to ${SELLER_FONT_MAX_BYTES / 1024 / 1024} MB can be used.`;
      return;
    }
    fontBusy.value = true;
    status.value = `Reading ${file.name}…`;
    try {
      const bytes = await file.arrayBuffer();
      const fileName = file.name.slice(-SELLER_FONT_NAME_MAX);
      // The reader takes a copy: the bytes stay here for the export.
      const data = await readBookFont({ fileName, bytes });
      registerSellerFont(data);
      fonts.set(fileName, { data, bytes });
      setTitleFont(fileName);
      status.value = `Your font “${data.name}” now sets the titles and headings.`;
    } catch (error) {
      fontError.value = `“${file.name}” can’t be used. ${error instanceof Error ? error.message : String(error)}`;
      status.value = '';
    } finally {
      fontBusy.value = false;
    }
  },

  removeFont(): void {
    fontError.value = null;
    setTitleFont(null);
    status.value = 'Font removed. Titles and headings are in the book’s own font again.';
    pendingFocus.value = 'builder-title-font';
  },
  fieldError,
  invalid,
  version,
  setInvalid,

  /** First render (server and client): the sample book, laid out with the lists the page passed in. */
  init({ themes, initialLists, buildYear }: { themes: WordListInfo[]; initialLists: WordLists; buildYear: number }): void {
    if (layout.value) return;
    year.value = buildYear;
    themeList.value = themes;
    lists.value = initialLists;
    relayout(spec.value);
  },

  /** After hydration: bring back this visitor's draft, if there is one. */
  start(): void {
    if (started) return;
    started = true;
    year.value = new Date().getUTCFullYear();
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(DRAFT_KEY);
    } catch {
      // Storage blocked: start from the sample.
    }
    const parsed = saved ? parseSpec(saved) : null;
    // Without a draft the first render's layout (the sample book) stands.
    if (parsed?.ok) {
      spec.value = parsed.spec;
      restored.value = true;
      run(false);
    }
    // A preset link (?preset=christmas) opens that book; over a different draft, it asks first.
    const preset = bookPreset(presetFromSearch(location.search));
    if (!preset) return;
    const url = new URL(location.href);
    url.searchParams.delete('preset');
    // The question is asked once: a reload keeps whatever the visitor chose.
    history.replaceState(history.state, '', url);
    if (parsed?.ok && serializeSpec(parsed.spec) !== serializeSpec(preset.spec)) pendingPreset.value = preset;
    else usePreset(preset);
  },

  /** "Use this book": the waiting preset replaces the visitor's draft. */
  acceptPreset(): void {
    const preset = pendingPreset.value;
    if (!preset) return;
    pendingPreset.value = null;
    usePreset(preset);
    pendingFocus.value = 'builder-book';
  },

  /** "Keep my book": the preset goes away. */
  declinePreset(): void {
    const preset = pendingPreset.value;
    pendingPreset.value = null;
    if (preset) status.value = `Kept your book; ${preset.name} wasn’t opened.`;
    pendingFocus.value = 'builder-book';
  },

  /** First interaction: load the PDF code in the background. */
  warm: prefetchPdf,

  /** Applies a previewed import (ImportPanel); auto-fit runs as after any change. */
  importWords(plan: ImportPlan): void {
    dismissUndo();
    imported.value = null;
    const before = spec.value;
    for (const change of plan.changes) {
      if (change.kind !== 'update' || (change.before.type !== 'wordsearch' && change.before.type !== 'scramble')) continue;
      const { id, words } = change.before;
      previousWords.set(id, { ...previousWords.get(id), [words.source]: words });
    }
    setSpec(applyImport(before, plan));
    // Fitted now, not after the pause, so what Undo compares against is what the import left.
    status.value = '';
    run(true);
    imported.value = { words: plan.words, before, applied: spec.value, expired: false };
    const fitted = status.value ? ` ${status.value}` : '';
    status.value = `Imported ${plan.words} ${plan.words === 1 ? 'word' : 'words'}. Undo import is available.${fitted}`;
  },

  undoImport(): void {
    const last = imported.value;
    if (!last || last.expired) return;
    // Never announce an undo that wouldn't change anything.
    if (undoBlocked(spec.value, last.before, last.applied)) {
      imported.value = { ...last, expired: true };
      status.value = 'The import can’t be undone here any more.';
      pendingFocus.value = 'builder-import-toggle';
      return;
    }
    dismissUndo();
    imported.value = null;
    setSpec(withoutImport(spec.value, last.before, last.applied));
    status.value = 'Import undone.';
    pendingFocus.value = 'builder-import-toggle';
  },

  dismissImport(): void {
    imported.value = null;
    pendingFocus.value = 'builder-import-toggle';
  },

  addSection(type: PuzzleKind): void {
    if (spec.value.sections.length >= BOOK_LIMITS.sections) return;
    dismissUndo();
    const next = withAddedSection(spec.value, type);
    const added = next.sections.at(-1)!;
    setSpec(next);
    status.value = `${sectionName(added, next.sections.length - 1)} added.`;
    pendingFocus.value = sectionId(added.id);
  },

  removeSection(id: string): void {
    const list = spec.value.sections;
    const index = list.findIndex((s) => s.id === id);
    if (index < 0 || list.length === 1) return;
    clearTimeout(undoTimer);
    removed.value = { section: list[index]!, index };
    setSpec({ ...spec.value, sections: list.filter((s) => s.id !== id) });
    status.value = `${sectionName(list[index]!, index)} removed. Undo is available for ${UNDO_MS / 1000} seconds.`;
    pendingFocus.value = 'builder-undo';
    armUndo();
  },

  undoRemove(): void {
    const gone = removed.value;
    if (!gone || spec.value.sections.length >= BOOK_LIMITS.sections) return;
    clearTimeout(undoTimer);
    removed.value = null;
    const sections = [...spec.value.sections];
    sections.splice(gone.index, 0, gone.section);
    setSpec({ ...spec.value, sections });
    status.value = `${sectionName(gone.section, gone.index)} is back.`;
    pendingFocus.value = sectionId(gone.section.id);
  },

  /** The Undo notice has focus or the pointer: hold the countdown; restart it on leaving. */
  holdUndo(hold: boolean): void {
    if (hold) clearTimeout(undoTimer);
    else if (removed.value) armUndo();
  },

  dismissUndo,

  moveSection(id: string, delta: -1 | 1): void {
    const next = withMovedSection(spec.value, id, delta);
    if (next === spec.value) return;
    setSpec(next);
    const to = next.sections.findIndex((s) => s.id === id);
    status.value = `${sectionName(next.sections[to]!, to)} moved to position ${to + 1} of ${next.sections.length}.`;
    // Keep focus on the pressed button; at either end it is disabled, so use the other one.
    const atEnd = delta === -1 ? to === 0 : to === next.sections.length - 1;
    pendingFocus.value = sectionId(id, (delta === -1) !== atEnd ? 'up' : 'down');
  },

  rerollSection(id: string): void {
    setSpec(withRerolledSection(spec.value, id));
    const index = spec.value.sections.findIndex((s) => s.id === id);
    status.value = `${sectionName(spec.value.sections[index]!, index)}: new puzzles. The other sections keep theirs.`;
  },

  /**
   * One puzzle's "New puzzle": `puzzle` is its number in the section as generated, `of` the
   * fingerprint it was made for. False (and no change) when the book has since moved on.
   */
  replacePuzzle(id: string, puzzle: number, of: string, take: number): boolean {
    return changePuzzle(id, puzzle, of, (section) => pushTake(section, puzzle, of, take));
  },

  /** Takes that puzzle's last replacement back. False when there is none to take back. */
  undoPuzzle(id: string, puzzle: number, of: string): boolean {
    return changePuzzle(id, puzzle, of, (section) => (replacedEntry(section, puzzle, of) ? popTake(section, puzzle, of) : null));
  },

  newSeed(): void {
    update({ seed: randomSeed() });
    status.value = 'New puzzles for the whole book.';
  },

  /** Moves focus to an issue's field (or the review). */
  goToIssue(issue: BookIssue): void {
    pendingFocus.value = issueTarget(issue, layout.value?.spec ?? spec.value);
  },

  downloadSettings(): void {
    saveFile(new Blob([serializeSpec(spec.value)], { type: 'application/json' }), settingsFileName(bookFileName(spec.value)));
    status.value = 'Settings downloaded.';
  },

  /** Reads a settings file; a good one waits for "Replace book". */
  async readSettings(file: File): Promise<void> {
    fileError.value = null;
    loadedFile.value = null;
    const parsed = parseSpec(await file.text());
    if (!parsed.ok) {
      fileError.value = { title: `“${file.name}” can’t be loaded`, message: parsed.message, ...(parsed.issues && { items: parsed.issues }) };
      return;
    }
    loadedFile.value = { name: file.name, spec: parsed.spec };
  },

  replaceBook(): void {
    const file = loadedFile.value;
    if (!file) return;
    clearTimeout(layoutTimer);
    dismissUndo();
    batch(() => {
      loadedFile.value = null;
      spec.value = file.spec;
      imported.value = null;
      version.value++;
      exportError.value = null;
    });
    saveDraft();
    run(false);
    status.value = `Loaded the settings from “${file.name}”.`;
    pendingFocus.value = 'builder-book';
  },

  cancelReplace(): void {
    loadedFile.value = null;
    pendingFocus.value = 'builder-load-settings';
  },

  /** Back to the sample book (after the confirm). */
  startOver(): void {
    clearTimeout(layoutTimer);
    dismissUndo();
    batch(() => {
      confirmReset.value = false;
      restored.value = false;
      spec.value = sampleBook();
      imported.value = null;
      version.value++;
      exportError.value = null;
    });
    saveDraft();
    run(false);
    status.value = 'Started over with the sample book.';
    pendingFocus.value = 'builder-book';
  },

  async exportPdf(): Promise<void> {
    if (exporting.value || fontBusy.value) return;
    const unfinished = invalid.value.keys().next().value;
    if (unfinished !== undefined) {
      pendingFocus.value = unfinished;
      return;
    }
    if (pending.value) run(true);
    const stopped = () => {
      const first = blocking.value[0];
      if (first) state.goToIssue(first);
      return first !== undefined;
    };
    if (stopped()) return;
    controller = new AbortController();
    batch(() => {
      exporting.value = true;
      progress.value = null;
      exportError.value = null;
    });
    // The shaped puzzles are made first: words that find no room stop the export at their field.
    if (shapeCheck.checking.peek() || crosswordCheck.checking.peek()) {
      const asked = spec.peek();
      status.value = crosswordCheck.checking.peek() ? 'Making the crosswords…' : 'Checking that the words fit the shape…';
      // Cancel ends the wait at once.
      await Promise.race([Promise.all([shapeCheck.whenDone(), crosswordCheck.whenDone()]), new Promise((resolve) => controller!.signal.addEventListener('abort', resolve, { once: true }))]);
      const cancelled = controller.signal.aborted;
      let expected = asked;
      while (autoFitted.has(expected)) expected = autoFitted.get(expected)!;
      if (cancelled || spec.peek() !== expected || stopped()) {
        controller = null;
        exporting.value = false;
        status.value = cancelled ? 'Export cancelled.' : '';
        return;
      }
    }
    const current = spec.value;
    const font = fontOf(current);
    // Browser tests fix the date so two exports are byte-identical.
    const creationDate = (globalThis as { __KPM_PDF_DATE__?: string }).__KPM_PDF_DATE__;
    try {
      const { blob, fileName } = await exportBookPdf(current, {
        signal: controller.signal,
        onProgress: (p) => (progress.value = p),
        ...(creationDate && { creationDate }),
        ...(font && { font: { fileName: current.titleFont!, bytes: font.bytes } }),
      });
      saveFile(blob, fileName);
      status.value = `Your PDF is downloading: ${fileName}.`;
    } catch (error) {
      if (!isAbort(error)) exportError.value = toolError(error, { puzzle: 'book', seed: current.seed });
      else status.value = 'Export cancelled.';
    } finally {
      controller = null;
      batch(() => {
        exporting.value = false;
        progress.value = null;
      });
    }
  },

  cancelExport(): void {
    controller?.abort();
  },
};
