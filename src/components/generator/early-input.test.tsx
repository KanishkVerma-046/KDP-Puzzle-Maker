// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { takeEarlyInput } from './early-input';

const page = () => {
  document.body.innerHTML = `
    <astro-island><div data-early-input>
      <input id="t" value="Animals">
      <textarea id="w" data-initial="one"></textarea><textarea id="same" data-initial="x">x</textarea>
      <input id="c" type="checkbox">
      <input id="r1" type="radio" name="l" checked><input id="r2" type="radio" name="l">
      <select id="s"><option value="a" selected>a</option><option value="b">b</option></select>
    </div></astro-island>
    <input id="outside" value="x">`;
  const el = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  const seen: string[] = [];
  for (const type of ['input', 'change']) document.addEventListener(type, (e) => seen.push(`${type}:${(e.target as Element).id}`));
  return { el, seen };
};

describe('takeEarlyInput', () => {
  it('does nothing while every control shows what the HTML said', () => {
    const { el, seen } = page();
    // As after hydration: the textareas' own text is gone, their values are not.
    el<HTMLTextAreaElement>('w').value = 'one';
    el<HTMLTextAreaElement>('same').textContent = '';
    el<HTMLTextAreaElement>('same').value = 'x';
    takeEarlyInput()();
    expect(seen).toEqual([]);
  });

  it('hands over what was changed before the islands started, even if a render put it back since', () => {
    const { el, seen } = page();
    el('t').value = 'Birds';
    el<HTMLTextAreaElement>('w').value = 'two';
    el('c').checked = true;
    el('r2').checked = true;
    el<HTMLSelectElement>('s').value = 'b';
    el('outside').value = 'y';
    const replay = takeEarlyInput();
    el('t').value = 'Animals';
    el('c').checked = false;
    el('r1').checked = true;
    replay();
    expect(seen).toEqual(['input:t', 'input:w', 'change:c', 'change:r2', 'change:s']);
    expect([el('t').value, el('c').checked, el('r2').checked, el<HTMLSelectElement>('s').value]).toEqual(['Birds', true, true, 'b']);
  });
});
