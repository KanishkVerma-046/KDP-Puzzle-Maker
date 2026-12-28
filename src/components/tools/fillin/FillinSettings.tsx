import { useEffect } from 'preact/hooks';
import ErrorAnnouncer from '@components/generator/ErrorAnnouncer';
import { patchIfLate } from '@components/generator/late-island';
import SeedField from '@components/generator/SeedField';
import SkipToDownload from '@components/generator/SkipToDownload';
import { Field } from '@components/ui/Field';
import { Range } from '@components/ui/Range';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { Switch } from '@components/ui/Switch';
import { TextInput } from '@components/ui/TextInput';
import { withUnit } from '@lib/kdp';
import { creditDefault, LARGE_PRINT_MIN_FONT_PT } from '@lib/pdf/fit';
import type { FillinSize } from '@lib/puzzles/fillin/limits';
import { FILLIN_LIMITS, parseSeed, PER_PAGE_COUNTS, sizeOptions } from '@lib/tools/fillin';
import { allowedPerPage, commitTitle, fitError, moved, newPuzzles, pageOptions, seedInvalid, settings, start, titleDraft, titleError, typeTitle, update, warm } from './state';

/**
 * Number fill-in settings (island, settings slot): title, grid size, puzzles, puzzles per
 * page, answer key, large print, page size, credit and seed. The first interaction starts
 * loading the PDF code.
 */
function FillinSettings() {
  useEffect(() => start('settings'), []);
  const s = settings.value;
  const allowed = allowedPerPage.value;

  return (
    <div class="flex flex-col gap-5" onFocusIn={warm} onPointerDown={warm} data-early-input>
      <ErrorAnnouncer />
      <SkipToDownload id="fillin" />
      <Field id="fillin-title" label="Title" error={titleError.value ?? undefined}>
        <TextInput name="title" autoComplete="off" value={titleDraft.value ?? s.title} maxLength={FILLIN_LIMITS.titleMax} onInput={(event) => typeTitle(event.currentTarget.value)} onBlur={commitTitle} />
      </Field>

      <Field id="fillin-size" label="Grid size" hint="A bigger grid has more numbers to place.">
        <Select name="size" value={String(s.size)} options={sizeOptions(s)} onChange={(event) => update({ size: Number(event.currentTarget.value) as FillinSize })} />
      </Field>

      <Field id="fillin-puzzles" label="Puzzles">
        <Range name="puzzles" min={1} max={FILLIN_LIMITS.maxPuzzles} value={s.puzzles} unit={s.puzzles === 1 ? 'puzzle' : 'puzzles'} onValueChange={(puzzles) => update({ puzzles })} />
      </Field>

      <SegmentedControl<string>
        name="fillin-per-page"
        legend="Puzzles per page"
        options={PER_PAGE_COUNTS.map((n) => ({ value: String(n), label: String(n), disabled: n !== s.perPage && !allowed.includes(n) }))}
        value={String(s.perPage)}
        onChange={(value) => update({ perPage: Number(value) as (typeof PER_PAGE_COUNTS)[number] })}
        hint="A count that won’t fit this grid and page is greyed out."
        error={fitError.value ?? undefined}
        fullWidth
      />

      <Switch
        id="fillin-answer-page"
        label="Answer key"
        hint="The same grids again, with every number filled in."
        checked={s.answerPage}
        onChange={(event) => update({ answerPage: event.currentTarget.checked })}
      />
      <Switch
        id="fillin-large-print"
        label="Large print"
        hint={`Our large-print standard: every number and word at ${withUnit(LARGE_PRINT_MIN_FONT_PT, 'pt')} or larger, in Atkinson Hyperlegible.`}
        checked={s.largePrint}
        onChange={(event) => update({ largePrint: event.currentTarget.checked })}
      />

      <Field id="fillin-page" label="Page size">
        <Select name="page" value={s.pageSize} options={pageOptions.value} onChange={(event) => update({ pageSize: event.currentTarget.value })} />
      </Field>
      <Switch
        id="fillin-credit"
        label="Credit line"
        hint="A small “Made with” line at the foot of each page. Never required."
        checked={s.credit ?? creditDefault(s.pageSize)}
        onChange={(event) => update({ credit: event.currentTarget.checked })}
      />

      <SeedField
        id="fillin-seed"
        seed={s.seed}
        parse={parseSeed}
        onSeed={(seed) => update({ seed })}
        onValidity={(valid) => (seedInvalid.value = !valid)}
        onNewPuzzle={newPuzzles}
        newLabel="New puzzles"
        hint="The same settings and seed always make the same puzzles."
      />
    </div>
  );
}

export default patchIfLate(FillinSettings, moved);
