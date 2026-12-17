(() => {
  const dataUrl = "./assets/data/bacheca.json";
  let boardPromise;
  const { escapeHtml } = window.LetherelShared;
  const { isVisible } = window.LetherelContent;
  const count = document.querySelector("[data-bacheca-count]");

  function loadBoard() {
    if (!boardPromise) {
      boardPromise = fetch(dataUrl, { cache: "no-store" })
        .then(response => {
          if (!response.ok) throw new Error(`Bacheca JSON non disponibile (HTTP ${response.status}).`);
          return response.json();
        })
        .then(board => {
          if (!board?.page || !Array.isArray(board.missions)) {
            throw new Error("Il JSON della Bacheca non contiene pagina e missioni.");
          }
          const missions = board.missions.filter(mission => mission?.title && isVisible(mission));
          if (count) {
            count.textContent = String(missions.length);
            count.hidden = false;
          }
          return { ...board, missions };
        })
        .catch(error => {
          boardPromise = null;
          throw error;
        });
    }
    return boardPromise;
  }

  function createMissionCard(mission, board = {}) {
    if (!mission?.title || !isVisible(mission)) return "";

    const labels = board.labels || {};
    const artwork = mission.artwork || {};
    const imageMarkup = artwork.src
      ? `<img class="mission-art" src="${escapeHtml(artwork.src)}" alt="${escapeHtml(artwork.alt || "")}" loading="lazy">`
      : `<div class="mission-art image-placeholder" role="img" aria-label="Immagine non disponibile per ${escapeHtml(mission.title)}"></div>`;
    const companions = mission.companions || {};
    const companionEntries = [
      ...(Array.isArray(companions.fixed) ? companions.fixed : []),
      ...(companions.alternatives?.names?.length
        ? [companions.alternatives.names.join(` ${companions.alternatives.joiner || "o"} `)]
        : [])
    ];
    const companionMarkup = companionEntries.length
      ? `<div class="mission-companions"><strong>${escapeHtml(labels.recommendedCompanions || "Compagni consigliati")}</strong><ul class="mission-companion-list">${companionEntries.map(name => `<li>${escapeHtml(name)}</li>`).join("")}</ul></div>`
      : "";
    const profileMarkup = (Array.isArray(mission.profile) ? mission.profile : []).map(metric => {
      const maximum = Math.max(0, Math.min(20, Number(metric.maximum) || 0));
      const value = Math.max(0, Math.min(maximum, Number(metric.value) || 0));
      return `<div class="metric">${escapeHtml(metric.label)}<strong aria-label="${value} su ${maximum}">${"■".repeat(value)}<span class="empty-bar">${"□".repeat(maximum - value)}</span></strong></div>`;
    }).join("");
    const reward = mission.reward || {};
    const rewardDetails = [reward.distribution, reward.note].filter(Boolean).map(escapeHtml).join(" · ");
    const duration = mission.duration;
    const durationMarkup = duration?.count != null
      ? `<span class="mission-duration"><span class="duration-content">${duration.approximate ? '<span class="duration-approx">≈</span>' : ""}<strong class="duration-number">${escapeHtml(duration.count)}</strong><span class="duration-unit">${escapeHtml(duration.unit)}</span></span></span>`
      : "";

    const inProgress = board.currentMissionId && mission.id === board.currentMissionId;
    const detailsMarkup = `
      <div class="card-kicker"><span>${escapeHtml(mission.location)}</span></div>
      <h3>${escapeHtml(mission.title)}</h3>
      <p class="contractor">${escapeHtml(labels.contractor || "Contraente")} · ${escapeHtml(mission.contract?.client)}</p>
      <p>${escapeHtml(mission.contract?.description)}</p>
      ${companionMarkup}
      <div class="mission-bars">${profileMarkup}</div>
      <div class="mission-bottom">
        <span class="reward">${escapeHtml(reward.amount)}<small>${rewardDetails}</small></span>
        <div class="mission-bottom-meta">${durationMarkup}</div>
      </div>`;
    return `<article class="mission-card" data-mission-id="${escapeHtml(mission.id)}">
      ${inProgress ? `
        <div class="mission-featured-art">${imageMarkup}</div>
        <div class="mission-details">
          <span class="mission-status">Missione in corso</span>
          ${detailsMarkup}
        </div>` : `${imageMarkup}${detailsMarkup}`}
    </article>`;
  }

  function insertMissionCard(container, mission, board = {}) {
    if (!container) return null;
    const markup = createMissionCard(mission, board);
    if (!markup) return null;

    container.insertAdjacentHTML("beforeend", markup);
    return container.lastElementChild;
  }

  function loadingMarkup() {
    return `<section class="page-intro"><div class="eyebrow">${escapeHtml("Distretto Rovere")}</div><h1 class="page-title">Bacheca</h1><p class="page-lede" role="status">Caricamento delle missioni…</p></section>`;
  }

  function createBoardMarkup(page) {
    return `<section class="page-intro"><div class="eyebrow">${escapeHtml(page.district)}</div><h1 class="page-title">${escapeHtml(page.title)}</h1>${(page.introduction || []).map(paragraph => `<p class="page-lede">${escapeHtml(paragraph)}</p>`).join("")}</section><div class="card-grid" data-mission-grid></div>`;
  }

  async function renderBacheca(root, isCurrent = () => true) {
    try {
      const board = await loadBoard();
      if (!isCurrent()) return;

      root.innerHTML = createBoardMarkup(board.page);
      const grid = root.querySelector("[data-mission-grid]");
      const current = board.currentMissionId
        && board.missions.find(mission => mission.id === board.currentMissionId);
      if (current) {
        const row = document.createElement("div");
        row.className = "mission-featured";
        insertMissionCard(row, current, board);
        grid.append(row);
      }
      for (const mission of board.missions) {
        if (mission !== current) insertMissionCard(grid, mission, board);
      }

      if (!board.missions.length) {
        grid.insertAdjacentHTML("beforebegin", '<p class="page-lede">Nessuna missione disponibile in Bacheca.</p>');
      }
    } catch (error) {
      console.error("[bacheca] Impossibile caricare le missioni.", error);
      if (isCurrent()) {
        const message = window.location?.protocol === "file:"
          ? "Hai aperto index.html come file locale: il browser blocca il caricamento del JSON. Avvia Avvia-LetherelWorld.bat oppure visita la versione pubblicata su GitHub Pages."
          : "Non è stato possibile caricare le missioni. Verifica che assets/data/bacheca.json sia disponibile e ricarica la pagina.";
        root.innerHTML = `<section class="page-intro"><div class="eyebrow">Distretto Rovere</div><h1 class="page-title">Bacheca</h1><p class="page-lede" role="alert">${escapeHtml(message)}</p></section>`;
      }
    }
  }

  window.LetherelBacheca = {
    createMissionCard,
    insertMissionCard,
    loadingMarkup,
    loadBoard,
    render: renderBacheca
  };

  if (count) loadBoard().catch(() => {});
})();
