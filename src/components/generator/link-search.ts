import { LINK_TITLE_GLOBAL } from '@config/link-title';

/**
 * The query string the visitor arrived with: the address's, plus the title the head script
 * took out of it (src/config/link-title.ts).
 */
export function linkSearch(): string {
  const title = (window as unknown as Record<string, unknown>)[LINK_TITLE_GLOBAL];
  if (typeof title !== 'string') return window.location.search;
  const params = new URLSearchParams(window.location.search);
  params.set('title', title);
  return `?${params}`;
}
