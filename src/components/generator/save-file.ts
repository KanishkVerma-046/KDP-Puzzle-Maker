/** Saves bytes as a file download (a blob: URL, revoked after 30 s). No other imports: pages without a PDF worker use it too. */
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
