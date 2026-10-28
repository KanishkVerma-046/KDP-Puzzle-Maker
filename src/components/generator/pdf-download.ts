import { signal } from '@preact/signals';
import { createPdfClient, type PdfClient, type PdfStatus, type PrintableRequest } from '@lib/workers';

/*
 * The page’s PDF worker, shared by its generator islands. `prefetchPdf()` runs on the
 * first interaction with the tool, so pdf-lib and fontkit (the PDF chunk) have usually
 * loaded by the time Download PDF is pressed; `pdfStatus` lets the button show progress
 * when they haven’t.
 */

let client: PdfClient | null = null;
export const pdfStatus = signal<PdfStatus>('idle');

function pdfClient(): PdfClient {
  if (!client) {
    client = createPdfClient();
    client.subscribe((status) => (pdfStatus.value = status));
  }
  return client;
}

export const prefetchPdf = (): void => pdfClient().prefetch();

/** Saves bytes as a file download. */
export function saveFile(bytes: Uint8Array, fileName: string, type = 'application/pdf'): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Makes the printable in the PDF worker and saves it. Rejects with PdfExportError. */
export async function downloadPrintable(printable: PrintableRequest, fileName: string): Promise<void> {
  saveFile(await pdfClient().exportPrintable(printable), fileName);
}
