import type { APIRoute, GetStaticPaths } from 'astro';
import { printableFiles } from '@lib/printables/build';
import { printableSets } from '@lib/printables/catalog';
import type { PrintablePageSizeId } from '@lib/printables/sets';

/** Each printable set's PDF on each of its page sizes: /printables/<id>-<size>.pdf (T19). */
export const getStaticPaths = (() =>
  printableSets().flatMap((set) =>
    set.pageSizes.map((size) => ({ params: { file: `${set.id}-${size}` }, props: { id: set.id, size } })),
  )) satisfies GetStaticPaths;

export const GET: APIRoute<{ id: string; size: PrintablePageSizeId }> = async ({ props }) => {
  const { pdfs } = await printableFiles(props.id);
  return new Response(new Uint8Array(pdfs[props.size]), { headers: { 'Content-Type': 'application/pdf' } });
};
