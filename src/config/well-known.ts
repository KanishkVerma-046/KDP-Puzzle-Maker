import { isPlaceholder } from './site';

/*
 * ads.txt, /.well-known/security.txt and the IndexNow key file, written into dist/ after the build
 * (src/integrations/launch-files.ts). Imported by astro.config.mjs, so relative imports only.
 */

/** Google's AdSense certification authority ID, the fourth field of every ads.txt line. */
const GOOGLE_TAG_ID = 'f08c47fec0942fa0';

/**
 * ads.txt for an AdSense publisher ID ("ca-pub-…"), or null for no file. The line is the one
 * in Google's help (AdSense, "Ads.txt guide"): google.com, pub-…, DIRECT, f08c47fec0942fa0.
 */
export function adsTxt(publisherId: string | null): string | null {
  if (publisherId === null) return null;
  return `google.com, ${publisherId.replace(/^ca-/, '')}, DIRECT, ${GOOGLE_TAG_ID}\n`;
}

/** An IndexNow key: 8 to 128 letters, digits or dashes (indexnow.org, "Documentation"). */
export const INDEXNOW_KEY = /^[a-zA-Z0-9-]{8,128}$/;

/** The IndexNow key file, `/<key>.txt` holding the key, or null for no file. */
export function indexNowKeyFile(key: string | null): { path: string; text: string } | null {
  if (key === null) return null;
  if (!INDEXNOW_KEY.test(key)) throw new Error(`site.indexNowKey "${key}" is not an IndexNow key (8–128 letters, digits or dashes)`);
  return { path: `${key}.txt`, text: key };
}

/**
 * security.txt (RFC 9116): who to tell about a vulnerability. Expires a year after the build
 * (midnight UTC), so each deploy renews it. Until the owner's email is set, the contact is
 * the Contact page.
 */
export function securityTxt({ origin, email, now }: { origin: string; email: string; now: Date }): string {
  const expires = new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), now.getUTCDate()));
  const lines = [
    ...(isPlaceholder(email) ? ['# TODO(owner): set site.owner.email in src/config/site.ts; until then this points to the Contact page.'] : []),
    `Contact: ${isPlaceholder(email) ? new URL('/contact', origin).href : `mailto:${email}`}`,
    `Expires: ${expires.toISOString()}`,
    `Canonical: ${new URL('/.well-known/security.txt', origin).href}`,
    'Preferred-Languages: en',
  ];
  return `${lines.join('\n')}\n`;
}
