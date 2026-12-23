import { useEffect, useRef, useState } from 'preact/hooks';

/** A new error is announced after this pause in typing and rendering, as the calculators' are. */
export const ANNOUNCE_AFTER_MS = 600;
const LONGEST = 300;

/**
 * The polite live region for a tool's field errors: put it inside the element that holds
 * the fields. It reads the errors shown there (`[data-field-error]`, see Field) once
 * nothing has changed for a moment, and announces the ones that are new.
 */
export function ErrorAnnouncer() {
  const ref = useRef<HTMLParagraphElement>(null);
  const [text, setText] = useState('');

  useEffect(() => {
    const root = ref.current!.parentElement!;
    const shown = () =>
      Array.from(root.querySelectorAll('[data-field-error]'), (error) => {
        const label = root.querySelector(`label[for="${error.id.replace(/-error$/, '')}"]`)?.textContent;
        const message = `${label ? `${label}: ` : ''}${error.textContent}`;
        return message.length > LONGEST ? `${message.slice(0, LONGEST)}…` : message;
      });
    // Errors already there when the page starts are part of the page, not news.
    let said = new Set(shown());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const now = shown();
      const fresh = now.filter((message) => !said.has(message));
      said = new Set(now);
      if (fresh.length > 0) setText(fresh.join(' '));
      else if (now.length === 0) setText('');
    };
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(check, ANNOUNCE_AFTER_MS);
    };
    const observer = new MutationObserver(later);
    observer.observe(root, { subtree: true, childList: true, characterData: true });
    root.addEventListener('input', later);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      root.removeEventListener('input', later);
    };
  }, []);

  return (
    <p ref={ref} role="status" class="sr-only">
      {text}
    </p>
  );
}

export default ErrorAnnouncer;
