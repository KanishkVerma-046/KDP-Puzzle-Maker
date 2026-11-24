/**
 * The contact address written as HTML character references (`&#104;&#x65;…`), so the built
 * HTML never holds it in plain text for address harvesters, while the browser shows it and
 * follows the mailto link with no script. Our own code, instead of Cloudflare's Email
 * Obfuscation, which rewrites the page and injects a script the CSP blocks (turned off in
 * docs/launch.md). Decimal and hex alternate, so a single pattern doesn't undo it.
 */
export function encodeCharacters(text: string): string {
  return Array.from(text, (char, i) => {
    const code = char.codePointAt(0)!;
    return i % 2 === 0 ? `&#${code};` : `&#x${code.toString(16)};`;
  }).join('');
}

/** A mailto link to `email`, as trusted HTML for `set:html`, with the address encoded in both places. */
export function obfuscatedMailto(email: string, className?: string): string {
  const encoded = encodeCharacters(email);
  const classes = className ? ` class="${className.replace(/[^\w\s:-]/g, '')}"` : '';
  return `<a href="${encodeCharacters('mailto:')}${encoded}" translate="no"${classes}>${encoded}</a>`;
}
