import type { APIRoute, GetStaticPaths } from 'astro';
import { printableFiles } from '@lib/printables/build';
import { printableSets } from '@lib/printables/catalog';

/** Each printable set's preview, its first puzzle page as SVG: /printables/<id>.svg (T19). */
export const getStaticPaths = (() => printableSets().map((set) => ({ params: { file: set.id }, props: { id: set.id } }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ id: string }> = async ({ props }) => {
  const { preview } = await printableFiles(props.id);
  return new Response(preview, { headers: { 'Content-Type': 'image/svg+xml' } });
};
