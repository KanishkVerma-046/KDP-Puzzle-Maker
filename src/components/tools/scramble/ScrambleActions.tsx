import { useEffect } from 'preact/hooks';
import GeneratorActions from '@components/generator/GeneratorActions';
import { patchIfLate } from '@components/generator/late-island';
import { blockedReason } from '@components/generator/output';
import { download, downloading, exportError, init, moved, output, pdfStatus, print, printing, start, warm } from './state';

/** Word scramble actions (island, actions slot): Download PDF and Print. */
function ScrambleActions({ defaultWords }: { defaultWords: string[] }) {
  init({ defaultWords });
  useEffect(() => start('actions'), []);
  return (
    <GeneratorActions
      id="scramble"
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

export default patchIfLate(ScrambleActions, moved);
