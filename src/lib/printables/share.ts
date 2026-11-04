/*
 * Sharing links for printables: Pinterest's own share URL, a plain link (no Pinterest
 * script on the page, so nothing for the CSP to allow and nothing loaded until clicked).
 */

/** "Save to Pinterest": the pin's image, the page it links back to, and its description. */
export function pinterestShareUrl({ url, media, description }: { url: string; media: string; description: string }): string {
  const params = new URLSearchParams({ url, media, description });
  return `https://www.pinterest.com/pin/create/button/?${params}`;
}
