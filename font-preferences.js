(() => {
  const storageKey = 'ilyosFontChoice';
  const fontChoices = new Set(['manrope', 'inter', 'nunito', 'roboto']);
  const defaultChoice = 'manrope';
  const root = document.documentElement;

  function applyFontChoice(value) {
    const choice = fontChoices.has(value) ? value : defaultChoice;
    root.dataset.fontChoice = choice;
    document.querySelectorAll('[data-font-select]').forEach(select => {
      select.value = choice;
    });
  }

  try {
    applyFontChoice(localStorage.getItem(storageKey) || defaultChoice);
  } catch (error) {
    console.error('Could not load the saved font preference:', error);
    applyFontChoice(defaultChoice);
  }

  document.addEventListener('DOMContentLoaded', () => {
    applyFontChoice(root.dataset.fontChoice || defaultChoice);
  }, { once: true });

  document.addEventListener('change', event => {
    const select = event.target;
    if (!(select instanceof HTMLSelectElement) || !select.matches('[data-font-select]')) return;

    applyFontChoice(select.value);
    try {
      localStorage.setItem(storageKey, root.dataset.fontChoice);
    } catch (error) {
      console.error('Could not save the font preference:', error);
      window.dispatchEvent(new Event('ilyos-font-preference-error'));
    }
  });

  window.addEventListener('storage', event => {
    if (event.key === storageKey) applyFontChoice(event.newValue || defaultChoice);
  });
})();
