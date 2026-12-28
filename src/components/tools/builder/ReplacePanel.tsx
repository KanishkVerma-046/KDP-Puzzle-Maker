import { useEffect, useRef, useState } from 'preact/hooks';
import { Button } from '@components/ui/Button';
import type { BookPage, BookSlot } from '@lib/book/layout';
import { puzzleFingerprint, replacedEntry } from '@lib/book/replace';
import type { BookPreview } from './preview';
import { PREVIEW_ID } from './PreviewSlot';
import { state } from './state';

/*
 * "New puzzle" for each puzzle on the pages in view (R11): it replaces that puzzle and its
 * answer only, and "Undo" takes that one step back. The working button shows a spinner
 * and stays focusable (Button's loading), so focus stays where the visitor left it.
 */

const ID = `${PREVIEW_ID}-replace`;
const buttonId = (slot: BookSlot) => `${ID}-${slot.section}-${slot.index}`;
const ONE_AT_A_TIME = 'One change at a time: try again in a moment.';

/** The puzzle numbers each section of the job shows a replacement for, by section id. */
function replacedNumbers(preview: BookPreview): Map<string, number[]> {
  const plan = preview.plan.value;
  const sections = state.layout.value?.spec.sections ?? [];
  return new Map(sections.map((section, s) => {
    const at = plan?.sections[s];
    const items = at ? plan!.items.slice(at.first, at.first + at.count) : [];
    return [section.id, items.flatMap((item, i) => (item.take !== undefined ? [i + 1] : []))];
  }));
}

/** What to say of the replacements a change to the book took away; '' when it took none. */
function lapses(before: Map<string, number[]>, after: Map<string, number[]>): string {
  const sections = state.layout.value?.spec.sections ?? [];
  return sections
    .flatMap((section, s) => {
      const gone = (before.get(section.id) ?? []).filter((n) => !after.get(section.id)!.includes(n));
      const left = gone.filter((n) => n > section.count).length;
      const off = gone.length - left;
      const name = `Section ${s + 1}`;
      return [
        ...(off > 0 ? [`${name}: after that change, ${off === 1 ? 'a replacement no longer applies' : `${off} replacements no longer apply`}.`] : []),
        ...(left > 0 ? [`${name}: ${left === 1 ? 'a replaced puzzle is' : `${left} replaced puzzles are`} no longer in the book.`] : []),
      ];
    })
    .join(' ');
}

export function ReplacePanel({ preview, pages }: { preview: BookPreview; pages: readonly BookPage[] }) {
  /** The button id of the slot being worked on; one at a time. */
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  /** `busy` as of now: two presses can land before the next render. */
  const working = useRef(false);
  /** The next change of the book is this panel's own, with its own message. */
  const own = useRef(false);
  const replaced = useRef(replacedNumbers(preview));
  const book = useRef(state.version.value);
  const seen = useRef(state.spec.value);
  const loading = state.loadingThemes.value.size;
  // Any other change clears the last message, and says so if it took replacements away.
  useEffect(() => {
    if (loading > 0) return;
    const before = replaced.current;
    const after = replacedNumbers(preview);
    replaced.current = after;
    // Another book (settings loaded, Start over, a preset): its puzzles are not these.
    const another = book.current !== state.version.value;
    book.current = state.version.value;
    const mine = own.current;
    own.current = false;
    if (another) setMessage('');
    // The preview can be worked out again for an unchanged book: the last message stays.
    const changed = state.spec.value !== seen.current;
    seen.current = state.spec.value;
    if (!another && !mine) {
      const lost = lapses(before, after);
      if (changed || lost) setMessage(lost);
    }
  }, [preview.plan.value, state.version.value, loading]);
  const slots = pages.filter((p) => p.kind === 'puzzles').flatMap((p) => p.slots);
  const spec = state.layout.value?.spec;
  if (!spec) return null;

  const replace = async (slot: BookSlot) => {
    if (working.current) {
      setMessage(ONE_AT_A_TIME);
      return;
    }
    if (!preview.itemAt(slot)) {
      setMessage(
        preview.hasFailed(slot)
          ? `${slot.label} couldn’t be made with these settings, so there is no puzzle to replace. ${spec.sections[slot.section]?.type === 'maze' ? 'Change the section’s maze size or shape.' : spec.sections[slot.section]?.type === 'scramble' ? 'Change the section’s word list or words per puzzle.' : spec.sections[slot.section]?.type === 'fillin' ? 'Change the section’s grid size.' : spec.sections[slot.section]?.type === 'crossword' ? 'Change the section’s word list or words per puzzle.' : 'Change the section’s words per puzzle, grid size or grid shape.'}`
          : `${slot.label} is still being made. Try again in a moment.`,
      );
      return;
    }
    working.current = true;
    setBusy(buttonId(slot));
    setMessage(`Making a new puzzle for ${slot.label}…`);
    try {
      const found = await preview.findReplacement(slot);
      if (!found) {
        const full = spec.sections[slot.section];
        const why = full?.type === 'sudoku' && full.size === 4 ? 'No unused 4 × 4 answer grid is left for this section' : 'No different puzzle could be made';
        setMessage(`${why}, so ${slot.label} is unchanged.`);
      }
      else if (!(own.current = state.replacePuzzle(found.section, found.puzzle, found.of, found.take))) setMessage(`The book changed while ${slot.label} was being made, so it is unchanged.`);
      else {
        preview.adopt(found.item, found.take);
        setMessage(`${slot.label} has a new puzzle${spec.solutions.include ? ' and a new answer' : ''}. The other puzzles are unchanged.`);
      }
    } catch (error) {
      console.error('[book preview] new puzzle failed', error);
      setMessage(`A new puzzle couldn’t be made for ${slot.label}, so it is unchanged.`);
    } finally {
      working.current = false;
      setBusy(null);
    }
  };

  const plan = preview.plan.value;
  const rows = slots.map((slot) => {
    const at = preview.itemAt(slot);
    const of = at ? puzzleFingerprint(at.plan, at.k) : null;
    return { slot, at, of, undoable: at !== null && replacedEntry(at.section, at.puzzle, of!) !== undefined };
  });
  const sections = [...new Set(slots.map((s) => s.section))];
  const sorted = sections.some((s) => plan?.sections[s]?.order === 'easiest-first');

  const undo = (row: (typeof rows)[number]) => {
    if (working.current) {
      setMessage(ONE_AT_A_TIME);
      return;
    }
    if (!row.at) return;
    const last = replacedEntry(row.at.section, row.at.puzzle, row.of!)?.takes.length === 1;
    const done = state.undoPuzzle(row.at.section.id, row.at.puzzle, row.of!);
    own.current = done;
    setMessage(done ? `${row.slot.label}: its earlier puzzle is back.` : `There is nothing to undo for ${row.slot.label}.`);
    // The Undo button goes once nothing is left to undo: keep focus on its neighbour.
    if (done && last) document.getElementById(buttonId(row.slot))?.focus();
  };

  return (
    <div class="flex flex-col gap-2" data-replace>
      {rows.length > 0 && (
        <>
          <h4 id={`${ID}-title`} class="text-body-md font-semibold text-ink">
            Change one puzzle
          </h4>
          <p class="max-w-reading text-body-sm text-body">
            “New puzzle” replaces that puzzle and its answer. The others stay as they are. It lasts until a change remakes
            that puzzle: its own section’s puzzle settings or “New puzzles”, a new book seed, or a grid or maze shrinking to fit the page.
            {sorted && ' In an easiest-first section it keeps the same level and the same place.'}
          </p>
          <ul aria-labelledby={`${ID}-title`} class="flex flex-wrap gap-x-6 gap-y-2">
            {rows.map((row) => (
              <li key={buttonId(row.slot)} class="flex flex-wrap items-center gap-2">
                <span class="text-body-md sm:min-w-24 text-ink tabular-nums">{row.slot.label}</span>
                <Button id={buttonId(row.slot)} variant="secondary" size="sm" leadingIcon="refresh" loading={busy === buttonId(row.slot)} loadingText="" aria-label={`New puzzle for ${row.slot.label}`} onClick={() => void replace(row.slot)}>
                  New puzzle
                </Button>
                {row.undoable && (
                  <Button id={`${buttonId(row.slot)}-undo`} variant="tertiary" size="sm" aria-label={`Undo new puzzle for ${row.slot.label}`} onClick={() => undo(row)}>
                    Undo
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <p id={`${ID}-status`} role="status" class="min-h-6 text-body-sm text-body">
        {message}
      </p>
    </div>
  );
}
