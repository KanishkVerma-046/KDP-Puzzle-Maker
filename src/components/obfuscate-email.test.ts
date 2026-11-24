// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { encodeCharacters, obfuscatedMailto } from './obfuscate-email';

describe('obfuscatedMailto', () => {
  const email = 'hello@example.com';
  const html = obfuscatedMailto(email, 'wrap-anywhere');

  it('never writes the address in plain text', () => {
    expect(html).not.toContain(email);
    expect(html).not.toContain('@');
    expect(html).not.toContain('mailto');
  });

  it('decodes in the browser to the address and a working mailto link', () => {
    const box = document.createElement('div');
    box.innerHTML = html;
    const link = box.querySelector('a')!;
    expect(link.textContent).toBe(email);
    expect(link.getAttribute('href')).toBe(`mailto:${email}`);
    expect(link.getAttribute('class')).toBe('wrap-anywhere');
    expect(link.getAttribute('translate')).toBe('no');
  });

  it('writes only character references', () => {
    expect(encodeCharacters('a@b')).toBe('&#97;&#x40;&#98;');
    expect(encodeCharacters(email)).toMatch(/^(?:&#x?[0-9a-f]+;)+$/);
  });
});
