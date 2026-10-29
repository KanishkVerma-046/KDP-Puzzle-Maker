import { signal } from '@preact/signals';
import { createPdfClient, type BookExport, type BookExportOptions, type PdfClient, type PdfStatus, type PrintableRequest } from '@lib/workers';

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
export function saveFile(bytes: Uint8Array | Blob, fileName: string, type = 'application/pdf'): void {
  const url = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], { type }));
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

/** Makes a whole book's interior PDF in the PDF worker (the book builder). Rejects with PdfExportError, or AbortError. */
export const exportBookPdf = (spec: unknown, options: BookExportOptions): Promise<BookExport> => pdfClient().exportBook(spec, options);
