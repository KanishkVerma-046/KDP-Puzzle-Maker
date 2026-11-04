import type { APIRoute, GetStaticPaths } from 'astro';
import { printableFiles } from '@lib/printables/build';
import { printableSets } from '@lib/printables/catalog';

/** Each printable set's Pinterest pin, 1000 × 1500: /printables/<id>-pin.png (T19). */
export const getStaticPaths = (() =>
  printableSets().map((set) => ({ params: { file: `${set.id}-pin` }, props: { id: set.id } }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ id: string }> = async ({ props }) => {
  const { pin } = await printableFiles(props.id);
  return new Response(new Uint8Array(pin), { headers: { 'Content-Type': 'image/png' } });
};
