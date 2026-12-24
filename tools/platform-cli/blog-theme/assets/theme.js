/**
 * Folio · assets/theme.js
 * The few things HTML cannot do alone. Every page works without this file.
 * Layer: theme (first-party blog theme).
 */
(() => {
  const nav = document.querySelector('[data-site-nav]');
  const wide = window.matchMedia('(min-width: 750px)');
  // Open on a wide screen, where the menu is a row; closed on a phone. The header does this first.
  const fit = () => { if (nav) nav.open = wide.matches; };
  if (nav && !nav.hasAttribute('data-ready')) {
    fit();
    nav.setAttribute('data-ready', '');
  }
  wide.addEventListener('change', fit);

  const closeMenus = (except) => {
    document.querySelectorAll('.site-nav .submenu[open]').forEach((menu) => {
      if (!except || !menu.contains(except)) menu.open = false;
    });
  };
  document.addEventListener('click', (event) => { if (wide.matches) closeMenus(event.target); });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const menu = document.activeElement?.closest('.submenu[open]');
    if (menu) { menu.open = false; menu.querySelector('summary').focus(); } else closeMenus();
  });

  document.querySelectorAll('[data-submit-on-change]').forEach((field) => {
    field.form.querySelector('button[type="submit"]').hidden = true;
    field.addEventListener('change', () => field.form.submit());
  });

  if (navigator.clipboard) {
    document.querySelectorAll('[data-copy]').forEach((button) => {
      button.hidden = false;
      button.addEventListener('click', async () => {
        await navigator.clipboard.writeText(button.dataset.copy);
        const status = button.closest('.share').querySelector('[data-copy-status]');
        status.textContent = button.dataset.copied;
        const label = button.textContent;
        button.textContent = button.dataset.copied;
        setTimeout(() => { button.textContent = label; status.textContent = ''; }, 2500);
      });
    });
  }

  // After a form is sent the page reloads at the top; take the reader to the answer.
  // Again once loaded: arriving at a #fragment takes the focus away from it.
  const answer = document.querySelector('.form-status');
  if (answer) {
    answer.focus();
    window.addEventListener('load', () => requestAnimationFrame(() => answer.focus()));
  }
})();
