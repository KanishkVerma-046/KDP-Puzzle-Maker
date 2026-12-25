import { useEffect } from 'preact/hooks';
import { freshIfLate } from '@components/generator/late-island';
import GeneratorActions from '@components/generator/GeneratorActions';
import { blockedReason } from '@components/generator/output';
import { download, downloading, exportError, output, pdfStatus, print, printing, start, warm, moved } from './state';

/** Sudoku actions (island, actions slot): Download PDF and Print. */
function SudokuActions() {
  useEffect(() => start('actions'), []);
  return (
    <GeneratorActions
      id="sudoku"
      onDownload={() => void download()}
      onPrint={() => void print()}
      downloading={downloading.value}
      pdfStatus={pdfStatus.value}
      printing={printing.value}
      blocked={blockedReason(output.value)}
      error={exportError.value}
      onWarm={warm}
    />
  );
}

export default freshIfLate(SudokuActions, moved);
