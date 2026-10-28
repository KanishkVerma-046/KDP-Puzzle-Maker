import { effect, type ReadonlySignal } from '@preact/signals';

/**
 * Mirrors settings into the URL with replaceState once the visitor has changed something
 * (`touched`), keeping the hash. Returns the effect’s dispose function.
 */
export function syncUrl<S>(settings: ReadonlySignal<S>, search: (s: S) => string, touched: () => boolean): () => void {
  return effect(() => {
    const query = search(settings.value);
    if (!touched() || query === window.location.search) return;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query}${window.location.hash}`);
  });
}
