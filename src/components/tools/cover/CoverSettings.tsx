import { useEffect } from 'preact/hooks';
import { PagesField, PaperField, TrimField, UnitsField } from '../shared/BookFields';
import { state } from './state';

/** Cover calculator settings (island, settings slot). Shares state with CoverResult. */
export default function CoverSettings() {
  useEffect(state.startUrlSync, []);

  return (
    <div class="flex flex-col gap-5">
      <TrimField state={state} prefix="cover" />
      <PagesField state={state} prefix="cover" />
      <PaperField state={state} prefix="cover" hint="Paper sets the spine width: cream is thicker than white." />
      <UnitsField state={state} prefix="cover" />
    </div>
  );
}
