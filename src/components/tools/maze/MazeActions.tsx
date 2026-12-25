import { useEffect } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import GeneratorActions from '@components/generator/GeneratorActions';
import { blockedReason } from '@components/generator/output';
import { download, downloading, exportError, output, pdfStatus, print, printing, start, warm, moved } from './state';

/** Maze actions (island, actions slot): Download PDF and Print. */
function MazeActions() {
  useEffect(() => start('actions'), []);
  return (
    <GeneratorActions
      id="maze"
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

export default patchIfLate(MazeActions, moved);
