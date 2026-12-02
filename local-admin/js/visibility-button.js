(() => {
  const { escapeHtml } = window.LetherelShared;
  const { isVisible } = window.LetherelContent;

  function visibilityButton(record, name, dataset, value) {
    const visible = isVisible(record);
    return `<button type="button" class="record-action player-visibility" ${dataset}="${escapeHtml(value)}" aria-pressed="${visible}" aria-label="Visibile sul sito: ${escapeHtml(name)}" title="${visible ? "Nascondi dal sito" : "Mostra sul sito"}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>${visible ? "" : '<path d="m3 3 18 18"/>'}</svg>
    </button>`;
  }

  window.LetherelVisibilityButton = visibilityButton;
})();
