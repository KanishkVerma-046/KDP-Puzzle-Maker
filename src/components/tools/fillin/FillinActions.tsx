import { useEffect } from 'preact/hooks';
import GeneratorActions from '@components/generator/GeneratorActions';
import { patchIfLate } from '@components/generator/late-island';
import { blockedReason } from '@components/generator/output';
import { download, downloading, exportError, moved, output, pdfStatus, print, printing, start, warm } from './state';

/** Number fill-in actions (island, actions slot): Download PDF and Print. */
function FillinActions() {
  useEffect(() => start('actions'), []);
  return (
    <GeneratorActions
      id="fillin"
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

export default patchIfLate(FillinActions, moved);
