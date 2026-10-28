import { useEffect } from 'preact/hooks';
import GeneratorActions from '@components/generator/GeneratorActions';
import { download, downloading, exportError, pdfStatus, print, ready, runner, start, warm } from './state';

/** Sudoku actions (island, actions slot): Download PDF and Print. */
export default function SudokuActions() {
  useEffect(() => start('actions'), []);
  return (
    <GeneratorActions
      id="sudoku"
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
