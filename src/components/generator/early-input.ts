/*
 * A tool's controls work in the server HTML before its island has started, so a visitor on
 * a slow connection can change one that nothing is listening to yet. `takeEarlyInput` notes,
 * inside every `[data-early-input]` element, the controls that no longer show what the HTML
 * said; the function it returns hands those choices to the page as ordinary input and change
 * events. Call it just before the island's state starts, and the returned function just after.
 * Only server HTML has something to compare with: elements inside Astro's `<astro-island>`.
 */

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function change(el: Control): (() => void) | null {
  const send = (type: 'input' | 'change') => el.dispatchEvent(new Event(type, { bubbles: true }));
  if (el.tagName === 'SELECT') {
    const select = el as HTMLSelectElement;
    const options = Array.from(select.options);
    const first = options.find((o) => o.hasAttribute('selected')) ?? options[0];
    const value = select.value;
    if (value === first?.value) return null;
    return () => {
      select.value = value;
      send('change');
    };
  }
  const input = el as HTMLInputElement;
  if (input.type === 'checkbox' || input.type === 'radio') {
    const checked = input.checked;
    if (checked === input.defaultChecked || (input.type === 'radio' && !checked)) return null;
    return () => {
      input.checked = checked;
      send('change');
    };
  }
  const value = input.value;
  const initial = el.tagName === 'TEXTAREA' ? el.getAttribute('data-initial') : input.defaultValue;
  if (input.type === 'file' || initial === null || value === initial) return null;
  return () => {
    input.value = value;
    send('input');
  };
}

export function takeEarlyInput(within = 'astro-island [data-early-input]'): () => void {
  const changes = Array.from(document.querySelectorAll<Control>(`${within} :is(input, select, textarea)`), change);
  return () => changes.forEach((replay) => replay?.());
}
