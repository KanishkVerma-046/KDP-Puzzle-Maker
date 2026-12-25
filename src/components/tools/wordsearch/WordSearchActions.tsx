import { useEffect } from 'preact/hooks';
import { freshIfLate } from '@components/generator/late-island';
import GeneratorActions from '@components/generator/GeneratorActions';
import { blockedReason } from '@components/generator/output';
import { download, downloading, exportError, init, output, pdfStatus, print, printing, start, warm, moved } from './state';

/** Word search actions (island, actions slot): Download PDF and Print. */
function WordSearchActions({ defaultWords }: { defaultWords: string[] }) {
  init({ defaultWords });
  useEffect(() => start('actions'), []);
  return (
    <GeneratorActions
      id="wordsearch"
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

export default freshIfLate(WordSearchActions, moved);
