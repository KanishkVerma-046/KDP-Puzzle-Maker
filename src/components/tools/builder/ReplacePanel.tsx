import { useState } from 'preact/hooks';
import { Button } from '@components/ui/Button';
import type { BookPage, BookSlot } from '@lib/book/layout';
import { puzzleFingerprint, replacedEntry, smallSudokuSize } from '@lib/book/replace';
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

export function ReplacePanel({ preview, pages }: { preview: BookPreview; pages: readonly BookPage[] }) {
  /** The button id of the slot being worked on; one at a time. */
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const slots = pages.filter((p) => p.kind === 'puzzles').flatMap((p) => p.slots);
  const spec = state.layout.value?.spec;
  if (!spec) return null;

  const replace = async (slot: BookSlot) => {
    if (busy) {
      setMessage('One new puzzle at a time: try again in a moment.');
      return;
    }
    if (!preview.itemAt(slot)) {
      setMessage(`${slot.label} is still being made. Try again in a moment.`);
      return;
    }
    setBusy(buttonId(slot));
    setMessage(`Making a new puzzle for ${slot.label}…`);
    try {
      const found = await preview.findReplacement(slot);
      if (!found) setMessage(`No different puzzle could be made for ${slot.label}, so it is unchanged.`);
      else if (!state.replacePuzzle(found.section, found.puzzle, found.of, found.take)) setMessage(`The book changed while ${slot.label} was being made, so it is unchanged.`);
      else {
        preview.adopt(found.item, found.take);
        setMessage(`${slot.label} has a new puzzle${spec.solutions.include ? ' and a new answer' : ''}. The other puzzles are unchanged.`);
      }
    } catch (error) {
      console.error('[book preview] new puzzle failed', error);
      setMessage(`A new puzzle couldn’t be made for ${slot.label}, so it is unchanged.`);
    } finally {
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
  const small = sections.some((s) => plan && smallSudokuSize(plan.items[plan.sections[s]!.first]!) !== null);

  const undo = (row: (typeof rows)[number]) => {
    if (busy || !row.at) return;
    const last = replacedEntry(row.at.section, row.at.puzzle, row.of!)?.takes.length === 1;
    const done = state.undoPuzzle(row.at.section.id, row.at.puzzle, row.of!);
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
            “New puzzle” replaces that puzzle and its answer. The others stay as they are.
            {sorted && ' In an easiest-first section it keeps the same level and the same place.'}
            {small && ' On 6 × 6 and 4 × 4 grids it lasts while the book keeps the same number and levels of that size.'}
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
