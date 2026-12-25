import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';

/**
 * An island whose code arrives after the shared state has moved off the values the server drew
 * (after the makers' start fallback, or once another island has read the URL) would hydrate a
 * different page over that HTML, and Preact patches no attributes while hydrating: digits keep
 * the sample's places. Such an island is drawn anew once mounted. `moved` is read as it hydrates.
 */
export function freshIfLate<P extends object>(Island: ComponentType<P>, moved: () => boolean) {
  return function FreshIfLate(props: P) {
    const [late] = useState(moved);
    const [key, setKey] = useState(0);
    useEffect(() => {
      if (late) setKey(1);
    }, []);
    return <Island {...props} key={key} />;
  };
}
