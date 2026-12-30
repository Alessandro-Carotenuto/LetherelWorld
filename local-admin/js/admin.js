(() => {
  const viewTitles = { dashboard: "Dashboard", players: "Personaggi", "player-directory": "Players", places: "Luoghi", board: "Bacheca", adventures: "Avventure", calendar: "Calendario", cards: "Carte stampabili", cassa: "Cassa Distretto" };
  const viewPanels = [...document.querySelectorAll("[data-panel]")];
  const viewButtons = [...document.querySelectorAll("[data-view]")];
  const title = document.getElementById("view-title");
  const connectButton = document.getElementById("connect-button");
  const connectionLabel = document.getElementById("connection-label");
  const globalMessage = document.getElementById("global-message");
  let connected = false;

  function showMessage(text, kind = "") {
    globalMessage.textContent = text;
    globalMessage.dataset.kind = kind;
  }

  function setRepositoryReady(ready) {
    document.querySelectorAll("[data-requires-repository]").forEach(section => {
      section.inert = !ready;
      section.setAttribute("aria-disabled", String(!ready));
    });
  }

  const editors = {
    players: window.PlayerAdmin, places: window.PlacesAdmin, board: window.BoardAdmin,
    adventures: window.AdventuresAdmin, calendar: window.CalendarAdmin, cards: window.CardsAdmin,
    cassa: window.CassaAdmin, "player-directory": window.PlayerDirectoryAdmin
  };
  const initializationErrors = new Map();
  let activeView = "dashboard";
  let viewRevision = 0;

  async function openView(view) {
    activeView = view;
    const revision = ++viewRevision;
    viewPanels.forEach(panel => { panel.hidden = panel.dataset.panel !== view; });
    viewButtons.forEach(button => button.classList.toggle("active", button.dataset.view === view));
    title.textContent = viewTitles[view] || viewTitles.dashboard;
    if (!connected) return;
    const panel = viewPanels.find(item => item.dataset.panel === view);
    const sections = [...(panel?.querySelectorAll("[data-requires-repository]") || [])];
    if (panel?.matches("[data-requires-repository]")) sections.push(panel);
    const setReady = ready => sections.forEach(section => {
      section.inert = !ready;
      section.setAttribute("aria-disabled", String(!ready));
    });
    showMessage("");
    setReady(false);
    try {
      if (initializationErrors.has(view)) throw initializationErrors.get(view);
      await editors[view]?.load();
      if (revision === viewRevision) {
        setReady(true);
        return true;
      }
    } catch (error) {
      if (revision === viewRevision) showMessage(`Lettura dei dati non riuscita: ${error.message}`, "error");
    }
  }

  async function connect() {
    connectButton.disabled = true;
    connectButton.textContent = "Collegamento…";
    showMessage("");
    try {
      const folderName = await LocalRepository.connect();
      connected = true;
      connectionLabel.textContent = `Cartella collegata: ${folderName}`;
      connectionLabel.title = folderName;
      setRepositoryReady(true);
      await openView(activeView);
    } catch (error) {
      if (error.name === "AbortError") {
        showMessage("Selezione annullata. Nessun file è stato modificato.");
        return;
      }
      connected = false;
      setRepositoryReady(false);
      connectionLabel.textContent = "Cartella non collegata";
      showMessage(error.message, "error");
    } finally {
      connectButton.disabled = false;
      connectButton.textContent = connected ? "Cambia cartella" : "Collega cartella";
    }
  }

  function init() {
    for (const [view, editor] of Object.entries(editors)) {
      try {
        if (!editor) throw new Error(`Modulo ${viewTitles[view]} non caricato.`);
        editor.init();
      } catch (error) {
        initializationErrors.set(view, error);
      }
    }
    setRepositoryReady(false);
    viewButtons.forEach(button => button.addEventListener("click", () => openView(button.dataset.view)));
    document.addEventListener("letherel-edit-character", async event => {
      if (await openView("players")) window.PlayerAdmin.edit(event.detail);
    });
    connectButton.addEventListener("click", connect);
    if (!window.isSecureContext || typeof window.showDirectoryPicker !== "function") {
      showMessage("L’accesso diretto ai file richiede Chrome o Edge aggiornato. Apri questa pagina nel browser e prova di nuovo.", "error");
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
