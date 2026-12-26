/** Words for the printable cards' alt text. */

/** “a” or “an” before a grid's side, read aloud: an 8, an 11, an 18. */
export const article = (n: number): 'a' | 'an' => ([8, 11, 18].includes(n) ? 'an' : 'a');

/** A set's title inside a sentence: its first letter lower-cased, unless it starts with a holiday's name. */
export const lowerTitle = (title: string): string => (/^(Christmas|Thanksgiving|Valentine|St\. Patrick|Easter)\b/.test(title) ? title : `${title.charAt(0).toLowerCase()}${title.slice(1)}`);
