import { useEffect } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import { PagesField, PaperField, TrimField, UnitsField } from '../shared/BookFields';
import { state } from './state';

/** Spine calculator settings (island, settings slot). Shares state with SpineResult. */
function SpineSettings() {
  useEffect(state.startUrlSync, []);

  return (
    <div class="flex flex-col gap-5">
      <PagesField state={state} prefix="spine" />
      <PaperField state={state} prefix="spine" />
      <TrimField state={state} prefix="spine" hint="The trim doesn’t change the spine; it sets KDP’s page limits." />
      <UnitsField state={state} prefix="spine" />
    </div>
  );
}

export default patchIfLate(SpineSettings, state.moved);
