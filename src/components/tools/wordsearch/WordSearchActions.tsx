import { useEffect } from 'preact/hooks';
import GeneratorActions from '@components/generator/GeneratorActions';
import { download, downloading, exportError, init, pdfStatus, print, ready, runner, start, warm } from './state';

/** Word search actions (island, actions slot): Download PDF and Print. */
export default function WordSearchActions({ defaultWords }: { defaultWords: string[] }) {
  init({ defaultWords });
  useEffect(() => start('actions'), []);
  return (
    <GeneratorActions
      id="wordsearch"
      onDownload={() => void download()}
      onPrint={print}
      downloading={downloading.value}
      pdfStatus={pdfStatus.value}
      disabled={!ready.value || !runner.result.value}
      error={exportError.value}
      onWarm={warm}
    />
  );
}
