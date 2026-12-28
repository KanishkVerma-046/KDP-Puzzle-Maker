import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { Field } from '@components/ui/Field';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { Textarea } from '@components/ui/Textarea';
import { decodeImport, detectLayout, IMPORT_LIMITS, planImport, type ImportLayout, type ImportOptions, type ImportPlan } from '@lib/book/import';
import { BOOK_LIMITS, type BookSpec } from '@lib/book/spec';
import type { WordSectionSpec } from '@lib/book/sections';
import { focusById, WholeNumberField } from './fields';
import { state } from './state';

/*
 * "Import words" under the sections (R10): paste text or choose a file, see what will be
 * imported and what is skipped, then confirm. Reading and planning: @lib/book/import.
 * Nothing changes the book until the confirm button; the import can then be undone.
 */

/** Planning and the spoken summary wait this long after typing. */
export const IMPORT_DELAY_MS = 300;
/** Skipped rows listed before "Show all". */
const SKIPPED_SHOWN = 100;
const BLANK_SHOWN = 30;
const DEFAULT_PUZZLES = 10;

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The import and its Undo, under the "Add a section" buttons. */
export function ImportWords() {
  const [open, setOpen] = useState(false);
  const imported = state.imported.value;
  const close = () => {
    setOpen(false);
    state.pendingFocus.value = 'builder-import-toggle';
  };
  return (
    <div class="mt-5 flex flex-col gap-3 border-t border-border pt-5">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button id="builder-import-toggle" variant="secondary" size="sm" leadingIcon="upload" aria-expanded={open} aria-controls="builder-import" onClick={() => setOpen(!open)}>
          Import words
        </Button>
        <p class="text-body-sm text-mute">Paste a word list or open a .csv or .txt file for your word searches and word scrambles.</p>
      </div>
      {imported && (
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-border-soft px-4 py-3">
          <p class="min-w-0 text-body-md text-ink">
            Imported {count(imported.words, 'word')}.
            {imported.expired && ' It can no longer be undone here: you have changed what it added, and undoing would lose that.'}
          </p>
          <div class="flex gap-2">
            {!imported.expired && (
              <Button id="builder-import-undo" variant="secondary" size="sm" onClick={state.undoImport}>
                Undo import
              </Button>
            )}
            <Button variant="tertiary" size="sm" onClick={state.dismissImport}>
              Dismiss
            </Button>
          </div>
        </div>
      )}
      <div id="builder-import">{open && <ImportPanel onClose={close} />}</div>
    </div>
  );
}

const isWordSection = (s: BookSpec['sections'][number]): s is WordSectionSpec => s.type === 'wordsearch' || s.type === 'scramble';

const sectionLabel = (s: WordSectionSpec, index: number) =>
  `Section ${index + 1}: ${s.title || (s.type === 'scramble' ? 'Word scramble' : 'Word search')} (${s.words.source === 'custom' ? count(s.words.list.length, 'word') : 'theme lists'})`;

/**
 * The section an import starts on: a word search with its own list, else the first, else the
 * same among word scrambles, else a new word search.
 */
function defaultTarget(spec: BookSpec): string {
  const sections = spec.sections.filter(isWordSection).sort((a, b) => Number(a.type === 'scramble') - Number(b.type === 'scramble'));
  const own = sections.find((s) => s.words.source === 'custom' && s.type === sections[0]!.type);
  return (own ?? sections[0])?.id ?? 'new';
}

function ImportPanel({ onClose }: { onClose: () => void }) {
  const spec = state.spec.value;
  const [pasted, setPasted] = useState('');
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [chosenLayout, setLayout] = useState<ImportLayout | null>(null);
  const [chosenTarget, setTarget] = useState<string | null>(null);
  const [mode, setMode] = useState<'add' | 'replace'>('add');
  const [puzzles, setPuzzles] = useState(DEFAULT_PUZZLES);
  const [badNumber, setBadNumber] = useState(false);
  const [settled, setSettled] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [said, setSaid] = useState('');
  const input = useRef<HTMLInputElement>(null);
  /** The latest file chosen: a slower earlier read is ignored. */
  const reading = useRef(0);

  useEffect(() => void focusById('builder-import-text'), []);

  const text = file?.text ?? pasted;
  useEffect(() => {
    setShowAll(false);
    // A file arrives whole; typing waits for a pause.
    if (file || pasted === '') return setSettled(file?.text ?? '');
    const timer = setTimeout(() => setSettled(pasted), IMPORT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pasted, file]);

  const layout = chosenLayout ?? detectLayout(settled);
  const searches = spec.sections.flatMap((s, i) => (isWordSection(s) ? [{ section: s, index: i }] : []));
  const full = spec.sections.length >= BOOK_LIMITS.sections;
  const fresh = chosenTarget === 'new' || chosenTarget === 'new-scramble';
  const known = chosenTarget !== null && (searches.some((s) => s.section.id === chosenTarget) || (fresh && !full));
  // Themes always make new sections: the only choice is their kind.
  const target = layout === 'themes' ? (chosenTarget === 'new-scramble' ? 'new-scramble' : 'new') : known ? chosenTarget : defaultTarget(spec);
  const current = searches.find((s) => s.section.id === target)?.section.words;
  const hasWords = current?.source === 'custom' && current.list.length > 0;
  const options: ImportOptions = { layout, target, mode, puzzles };
  const needsPuzzles = layout === 'themes' || target === 'new' || target === 'new-scramble';
  const oneList = layout !== 'themes';

  const result = useMemo(() => (settled.trim() ? planImport(spec, settled, options) : null), [spec, settled, layout, target, mode, puzzles]);
  const plan = result?.ok ? result : null;
  const ready = plan !== null && plan.words > 0 && settled === text && !(needsPuzzles && badNumber);

  const summary = !result
    ? ''
    : !result.ok
      ? result.message
      : `${count(result.words, 'word')} will be imported. ${result.skipped.length === 0 ? 'Nothing is skipped.' : `${count(result.skipped.length, 'entry', 'entries')} will be skipped.`}`;
  useEffect(() => {
    const timer = setTimeout(() => setSaid(summary), IMPORT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [summary]);

  const readFile = async (chosen: File) => {
    const turn = ++reading.current;
    setFileError(null);
    setFile(null);
    // Checked before reading, so a huge file is never loaded.
    let decoded: ReturnType<typeof decodeImport>;
    try {
      decoded = decodeImport(chosen.size > IMPORT_LIMITS.bytes ? new Uint8Array(IMPORT_LIMITS.bytes + 1) : new Uint8Array(await chosen.arrayBuffer()));
    } catch {
      decoded = { ok: false, message: 'The file couldn’t be read. Choose it again.' };
    }
    if (turn !== reading.current) return;
    if (decoded.ok) {
      setLayout(null);
      setFile({ name: chosen.name, text: decoded.text });
    } else setFileError(`“${chosen.name}”: ${decoded.message}`);
  };

  const confirm = () => {
    const fresh = planImport(state.spec.value, text, options);
    if (!fresh.ok || fresh.words === 0) return;
    state.importWords(fresh);
    onClose();
    state.pendingFocus.value = 'builder-import-undo';
  };

  return (
    <div role="group" aria-label="Import words" class="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 sm:p-5">
      <p class="max-w-reading text-body-md text-body">
        Your text or file is read in this browser; nothing is uploaded. Put words on their own lines or separate them with commas, semicolons or tabs. To fill several sections at once, use two columns with the headings theme and word, one word a row. For clue mode, use columns headed word and clue, or theme, word and clue.
      </p>
      {file ? (
        <div class="flex flex-wrap items-center gap-3">
          <p class="min-w-0 text-body-md break-all text-ink">Reading from “{file.name}”.</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setFile(null);
              state.pendingFocus.value = 'builder-import-text';
            }}
          >
            Remove file
          </Button>
        </div>
      ) : (
        <Field id="builder-import-text" label="Paste words">
          <Textarea name="importText" rows={6} spellcheck={false} value={pasted} onInput={(e) => setPasted((e.currentTarget as HTMLTextAreaElement).value)} />
        </Field>
      )}
      <div class="flex flex-wrap items-center gap-3">
        <Button id="builder-import-file" variant="secondary" size="sm" leadingIcon="upload" onClick={() => input.current?.click()}>
          Choose a file (.csv or .txt)
        </Button>
        <input
          ref={input}
          type="file"
          accept=".csv,.txt,.tsv,text/csv,text/plain,text/tab-separated-values"
          class="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-import-file
          onChange={(event) => {
            const chosen = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (chosen) void readFile(chosen);
          }}
        />
      </div>
      {fileError && <Callout tone="error" title={fileError} live />}

      <div class="grid items-start gap-5 sm:grid-cols-2">
        <SegmentedControl<ImportLayout>
          name="builder-import-layout"
          legend="What it holds"
          options={[
            { value: 'list', label: 'One word list' },
            { value: 'clues', label: 'Words and clues' },
            { value: 'themes', label: 'Themes and words' },
          ]}
          value={layout}
          onChange={setLayout}
          hint={
            layout === 'themes'
              ? 'First column the theme, then the word, unless a heading row says otherwise. Each theme becomes a new section. A column headed clue brings clues.'
              : layout === 'clues'
                ? 'First column the word, then its clue, unless a heading row says otherwise. Put quotes around a clue that has commas.'
                : 'Every word goes into one section.'
          }
          fullWidth
        />
        {oneList && (
          <Field id="builder-import-target" label="Put the words in">
            <Select
              name="importTarget"
              options={[...searches.map(({ section, index }) => ({ value: section.id, label: sectionLabel(section, index) })), ...(full ? [] : [{ value: 'new', label: 'A new word search section' }, { value: 'new-scramble', label: 'A new word scramble section' }])]}
              value={target}
              onChange={(e) => setTarget(e.currentTarget.value)}
            />
          </Field>
        )}
        {!oneList && (
          <SegmentedControl<'new' | 'new-scramble'>
            name="builder-import-kind"
            legend="Make sections of"
            options={[
              { value: 'new', label: 'Word search' },
              { value: 'new-scramble', label: 'Word scramble' },
            ]}
            value={target === 'new-scramble' ? 'new-scramble' : 'new'}
            onChange={setTarget}
            fullWidth
          />
        )}
        {oneList && hasWords && (
          <SegmentedControl<'add' | 'replace'>
            name="builder-import-mode"
            legend="The words already there"
            options={[
              { value: 'add', label: 'Keep and add' },
              { value: 'replace', label: 'Replace' },
            ]}
            value={mode}
            onChange={setMode}
            fullWidth
          />
        )}
        {needsPuzzles && (
          <WholeNumberField
            id="builder-import-puzzles"
            label="Puzzles in each new section"
            hint="Other settings are copied from your first section of the same kind."
            value={puzzles}
            min={1}
            max={BOOK_LIMITS.puzzlesPerSection}
            unit="puzzles"
            onCommit={setPuzzles}
            onInvalid={(_, message) => setBadNumber(message !== null)}
          />
        )}
      </div>

      {result && !result.ok && <Callout tone="error" title={result.message} live />}
      {plan && <Preview plan={plan} showAll={showAll} onShowAll={() => setShowAll(true)} />}
      <p role="status" class="sr-only">
        {said}
      </p>

      <div class="flex flex-wrap gap-3">
        <Button id="builder-import-confirm" size="sm" disabled={!ready} onClick={confirm}>
          {plan && plan.words > 0 ? `Import ${count(plan.words, 'word')}` : 'Import'}
        </Button>
        <Button size="sm" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

const SCROLL = 'max-h-56 overflow-y-auto rounded-sm border border-border bg-border-soft px-3 py-2 focus-visible:focus-ring';

function Preview({ plan, showAll, onShowAll }: { plan: ImportPlan; showAll: boolean; onShowAll: () => void }) {
  const skipped = showAll ? plan.skipped : plan.skipped.slice(0, SKIPPED_SHOWN);
  const blank = plan.blankRows;
  return (
    <div class="flex flex-col gap-3" data-import-preview>
      <h3 class="text-body-lg font-semibold text-ink">Before you import</h3>
      {plan.notes.length > 0 && (
        <Callout tone="warning" title="Check this">
          {plan.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </Callout>
      )}
      {plan.words === 0 ? (
        <p class="text-body-md text-ink">Nothing here can be imported.</p>
      ) : (
        <>
          <p class="text-body-md text-ink">
            {count(plan.words, 'word')} to import{plan.groups.length > 1 ? ` into ${plan.groups.length} new sections` : ''}.
          </p>
          <div role="region" aria-label="Words to import" tabIndex={0} class={SCROLL}>
            {plan.groups.map((group) => (
              <div key={group.name} class="py-1">
                <p class="text-label-sm text-ink">
                  {group.name}: {count(group.words.length, 'word')}
                  {group.clues ? ' with clues' : ''}
                </p>
                {group.clues ? (
                  <ul role="list" class="text-body-md break-words text-body">
                    {group.words.map((word, i) => (
                      <li key={word}>
                        {word}: {group.clues![i]}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p class="text-body-md break-words text-body">{group.words.join(', ')}</p>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {plan.skipped.length > 0 && (
        <>
          <p class="text-body-md text-ink">{count(plan.skipped.length, 'entry', 'entries')} skipped:</p>
          <ul role="list" aria-label="Skipped entries" tabIndex={0} class={SCROLL}>
            {skipped.map((s, i) => (
              <li key={i} class="text-body-md break-words text-body">
                Row {s.row}, “{s.text}”: {s.reason}.
              </li>
            ))}
          </ul>
          {skipped.length < plan.skipped.length && (
            <Button variant="tertiary" size="sm" class="self-start" onClick={onShowAll}>
              Show all {plan.skipped.length} skipped entries
            </Button>
          )}
        </>
      )}
      {blank.length > 0 && (
        <p class="text-body-sm text-mute">
          {count(blank.length, 'blank row')} ignored: {blank.length === 1 ? 'row' : 'rows'} {blank.slice(0, BLANK_SHOWN).join(', ')}
          {blank.length > BLANK_SHOWN ? ` and ${blank.length - BLANK_SHOWN} more` : ''}.
        </p>
      )}
    </div>
  );
}
