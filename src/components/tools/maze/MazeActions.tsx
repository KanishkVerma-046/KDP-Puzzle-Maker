import { useEffect } from 'preact/hooks';
import GeneratorActions from '@components/generator/GeneratorActions';
import { download, downloading, exportError, pdfStatus, print, ready, runner, start, warm } from './state';

/** Maze actions (island, actions slot): Download PDF and Print. */
export default function MazeActions() {
  useEffect(() => start('actions'), []);
  return (
    <GeneratorActions
      id="maze"
      onDownload={() => void download()}
      onPrint={print}
      downloading={downloading.value}
      pdfStatus={pdfStatus.value}
      disabled={!ready.value || !runner.results.value}
      error={exportError.value}
      onWarm={warm}
    />
  );
}
