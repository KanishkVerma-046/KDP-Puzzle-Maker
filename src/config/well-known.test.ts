import { describe, expect, it } from 'vitest';
import { adsTxt, indexNowKeyFile, securityTxt } from './well-known';

describe('indexNowKeyFile', () => {
  it('is no file while there is no key', () => {
    expect(indexNowKeyFile(null)).toBeNull();
  });

  it('is /<key>.txt holding the key', () => {
    expect(indexNowKeyFile('f4c63a792a61463e95f24d440bc9b689')).toEqual({
      path: 'f4c63a792a61463e95f24d440bc9b689.txt',
      text: 'f4c63a792a61463e95f24d440bc9b689',
    });
  });

  it('refuses a key IndexNow would reject', () => {
    expect(() => indexNowKeyFile('short')).toThrow(/IndexNow key/);
    expect(() => indexNowKeyFile('has spaces in it')).toThrow(/IndexNow key/);
  });
});

describe('adsTxt', () => {
  it('is no file while there is no publisher ID', () => {
    expect(adsTxt(null)).toBeNull();
  });

  it('is Google’s line, with the ID in ads.txt form (pub-, without ca-)', () => {
    expect(adsTxt('ca-pub-1234567890123456')).toBe('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
  });
});

describe('securityTxt', () => {
  const now = new Date('2026-10-30T12:00:00Z');
  const base = { origin: 'https://example.com', now };

  it('names the contact email and expires a year out (RFC 9116)', () => {
    const text = securityTxt({ ...base, email: 'hello@example.com' });
    expect(text).toContain('Contact: mailto:hello@example.com\n');
    expect(text).toContain('Expires: 2027-10-30T00:00:00.000Z\n');
    expect(text).toContain('Canonical: https://example.com/.well-known/security.txt\n');
    expect(text).toContain('Preferred-Languages: en\n');
    expect(text).not.toContain('TODO');
  });

  it('falls back to the contact page, with a TODO, while the email is a placeholder', () => {
    const text = securityTxt({ ...base, email: '[CONTACT EMAIL]' });
    expect(text).toContain('# TODO(owner): set site.owner.email');
    expect(text).toContain('Contact: https://example.com/contact\n');
    expect(text).not.toContain('mailto');
  });
});
