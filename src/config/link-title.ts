/*
 * Typed titles never go into the address (the address is what analytics records). Links made
 * before that carry ?title=, so a script first in <head>, ahead of Tag Manager, keeps the title
 * in memory and takes it out of the address; the makers read it back (`linkSearch`,
 * components/generator). Nothing is stored: a reload starts from the address as it now is.
 */

/** The `window` property holding the title the link carried. */
export const LINK_TITLE_GLOBAL = 'kpmLinkTitle';

/** The inline script (its hash goes into the page's CSP). */
export const linkTitleScript = [
  '(function () {',
  '  var params = new URLSearchParams(location.search);',
  "  if (!params.has('title')) return;",
  `  window.${LINK_TITLE_GLOBAL} = params.get('title');`,
  "  params.delete('title');",
  '  var query = params.toString();',
  "  history.replaceState(history.state, '', location.pathname + (query ? '?' + query : '') + location.hash);",
  '})();',
].join('\n');
