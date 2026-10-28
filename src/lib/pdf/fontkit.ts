import * as fontkitModule from '@pdf-lib/fontkit';

/*
 * fontkit, kept out of fonts.ts so the fit checks and layout (which the UI imports) never
 * pull it in: only document.ts, which embeds fonts, needs it.
 */

type Fontkit = typeof fontkitModule;

/**
 * fontkit's ESM build (what Vite bundles for browsers and workers) exports it only as
 * `default`; its typings and Node's CJS interop give the named exports. Take `default`
 * when it's there, so `create` exists in both (a namespace import broke the worker).
 */
export function unwrapFontkit(module: unknown): Fontkit {
  const { default: inner } = module as { default?: Fontkit };
  return inner && typeof inner.create === 'function' ? inner : (module as Fontkit);
}

const fontkit = unwrapFontkit(fontkitModule);

export { fontkit };
