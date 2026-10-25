/**
 * Site navigation: one list used by the header, the mobile menu, the footer
 * and the 404 page. Some routes don't exist yet (they arrive in T9–T17).
 */
export interface NavLink {
  label: string;
  href: string;
}

export const puzzleMakers: NavLink[] = [
  { label: 'Word search', href: '/word-search-maker' },
  { label: 'Sudoku', href: '/sudoku-generator' },
  { label: 'Maze', href: '/maze-generator' },
];

export const mainNav: NavLink[] = [
  { label: 'Book builder', href: '/book-builder' },
  { label: 'KDP calculators', href: '/kdp-calculators' },
  { label: 'Guides', href: '/guides' },
];

export const footerNav: NavLink[] = [
  { label: 'About', href: '/about' },
  { label: 'Privacy', href: '/privacy' },
  { label: 'Terms', href: '/terms' },
  { label: 'Contact', href: '/contact' },
];
