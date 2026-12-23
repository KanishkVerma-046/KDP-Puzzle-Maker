// The theme script, inlined in <head> by ThemeScript.astro (which adds its CSP hash). Plain
// JavaScript, run as written: no imports, no TypeScript.
(() => {
  const root = document.documentElement;
  // Marks that scripts run: without it the tools' buttons are hidden (global.css).
  root.dataset.js = '';
  const read = () => {
    try {
      return localStorage.getItem('theme');
    } catch {
      return null;
    }
  };
  const write = (choice) => {
    try {
      if (choice === 'system') localStorage.removeItem('theme');
      else localStorage.setItem('theme', choice);
    } catch {}
  };
  const apply = (choice) => {
    if (choice === 'light' || choice === 'dark') root.dataset.theme = choice;
    else delete root.dataset.theme;
  };
  apply(read());

  document.addEventListener('DOMContentLoaded', () => {
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    const sync = () => {
      const current = root.dataset.theme || 'system';
      document.querySelectorAll('[data-theme-choice]').forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.themeChoice === current));
      });
      // Browser chrome follows a forced theme; "system" restores the media-query pair.
      const forced = current === 'system' ? null : getComputedStyle(document.body).backgroundColor;
      metas.forEach((meta) => {
        meta.dataset.color ??= meta.content;
        meta.content = forced ?? meta.dataset.color;
      });
    };
    document.querySelectorAll('.theme-toggle').forEach((toggle) => (toggle.hidden = false));
    document.addEventListener('click', (event) => {
      const button = event.target instanceof Element && event.target.closest('[data-theme-choice]');
      if (!button) return;
      write(button.dataset.themeChoice);
      apply(button.dataset.themeChoice);
      sync();
    });
    sync();
  });
})();
