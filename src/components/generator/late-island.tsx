import { options, type ComponentType, type VNode } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import { takeEarlyInput } from './early-input';

/** A vnode as Preact keeps it: `__e` its DOM node, `__c` its component, `__` its parent. */
type Kept = VNode<Record<string, unknown>> & { __e?: Element | null; __?: unknown; __c?: { forceUpdate(): void } | null };

/** The two hooks used here (public in Preact's options, not in its types). */
const hooks = options as { diffed?: (vnode: VNode) => void };

/** Whether two settings objects hold different values. */
export const differs = (a: object, b: object): boolean => {
  const read = (o: object) => JSON.stringify(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));
  return read(a) !== read(b);
};

/**
 * Called as a late island starts to hydrate, while its HTML is still the server's: notes what
 * the visitor typed or chose, and every element and component that hydration goes through.
 */
function watch() {
  // Only islands whose code hasn't started: in the others, what was changed is in the state already.
  const replay = takeEarlyInput('astro-island[ssr]');
  const at = document.activeElement as HTMLInputElement | null;
  const caret = at && typeof at.selectionStart === 'number' ? ([at.selectionStart, at.selectionEnd!] as const) : null;
  const components = new Set<NonNullable<Kept['__c']>>();
  const before = hooks.diffed;
  const note = (vnode: VNode) => {
    const kept = vnode as Kept;
    // The root Preact wraps everything in has no parent, and can’t render by itself.
    if (kept.__c) void (kept.__ && components.add(kept.__c));
    // Preact patches no attributes while hydrating, yet takes the DOM to hold these props. Hand it the
    // attributes that are there instead, as it reads them itself when it renders over existing HTML,
    // and its next render puts every one right.
    else if (typeof kept.type === 'string' && kept.__e) {
      // `open` is the visitor’s: a section they opened stays open.
      kept.props = Object.fromEntries(Array.from(kept.__e.attributes, (a) => [a.name, a.value]).filter(([name]) => name !== 'open'));
    }
    before?.(vnode);
  };
  hooks.diffed = note;
  return {
    stop: () => void (hooks.diffed = before),
    patch() {
      // First the visitor's work, so that the render that follows agrees with it.
      replay();
      components.forEach((component) => component.forceUpdate());
      if (caret && at === document.activeElement) at!.setSelectionRange(...caret);
    },
  };
}

/**
 * An island whose code arrives after the shared state has moved off the values the server drew
 * (after the makers' start fallback, or once another island has read the URL) would hydrate a
 * different page over that HTML and keep the old positions, sizes and choices. Once hydrated it
 * is brought up to date in place: the same nodes, so focus and what the visitor typed stay.
 * `moved` is read as it hydrates.
 */
export function patchIfLate<P extends object>(Island: ComponentType<P>, moved: () => boolean) {
  return function PatchIfLate(props: P) {
    const [late] = useState(() => (typeof document !== 'undefined' && moved() ? watch() : null));
    // In the pass that hydrated, so no key can come between the island listening and the replay.
    useLayoutEffect(() => {
      late?.stop();
      late?.patch();
    }, []);
    return <Island {...props} />;
  };
}
