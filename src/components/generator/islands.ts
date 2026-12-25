import type { Signal } from '@preact/signals';
import { takeEarlyInput } from './early-input';
/** The islands a generator page shares state between. */
export type Island = 'settings' | 'actions' | 'preview';
const ISLANDS: readonly Island[] = ['settings', 'actions', 'preview'];
/** If an island never mounts (a script failed), start anyway after this long. */
const START_FALLBACK_MS = 3000;

/**
 * Returns the `start(island)` each island calls once mounted. `run` happens once, after all
 * three have hydrated: an island hydrating after a state change would keep the
 * server-rendered DOM (Preact doesn't patch a radio's `checked` while hydrating), so every
 * first render must match the HTML. `started` turns true once the URL has been read and the
 * early input replayed: until then nothing may be downloaded or printed (the sample on screen
 * may not be what was asked for).
 */
export function createIslandStart(run: () => void, started?: Signal<boolean>): (island: Island) => void {
  const mounted = new Set<Island>();
  let fallback: ReturnType<typeof setTimeout> | undefined;
  let ran = false;
  const once = () => {
    if (ran) return;
    ran = true;
    clearTimeout(fallback);
    // What the visitor changed before this moment is theirs: hand it to the running state.
    const replay = takeEarlyInput();
    run();
    replay();
    if (started) started.value = true;
  };
  return (island) => {
    mounted.add(island);
    if (ISLANDS.every((name) => mounted.has(name))) once();
    else fallback ??= setTimeout(once, START_FALLBACK_MS);
  };
}
