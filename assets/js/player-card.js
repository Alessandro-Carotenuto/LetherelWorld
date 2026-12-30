(() => {
  const { escapeHtml } = window.LetherelShared;

  function slugify(value) {
    return String(value ?? "").toLocaleLowerCase("it").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function formatClass(value) {
    return escapeHtml(value || "—")
      .replace(/\s*\[\s*([^\]]+?)\s*\]/g, ' <span class="class-archetype">[$1]</span>')
      .replace(/\)\s+(?=[A-ZÀ-ÖØ-Þ])/g, ")<br>");
  }

  function renderAudioPlayer(song, { playerName = "", infoId } = {}) {
    if (!song?.titolo || !song?.file) return "";

    const shortName = playerName.trim().split(/\s+/)[0];
    const titleId = escapeHtml(infoId || `mood-title-${slugify(shortName)}`);
    const safeName = escapeHtml(shortName);
    const safeFile = escapeHtml(song.file);
    const audioLabel = escapeHtml(shortName ? `Mood Song: ${shortName}` : song.titolo);
    const downloadName = shortName ? `Mood Song - ${safeName}.mp3` : "";
    const download = `<a class="mood-download" href="${safeFile}" download="${downloadName}" aria-label="Scarica ${audioLabel}" title="Scarica la canzone"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.75v8.5m0 0 3-3m-3 3-3-3M3 10.75v3.5h10v-3.5"/></svg></a>`;
    const infoLabel = shortName ? `Mostra il nome della canzone di ${safeName}` : `Info sul brano ${audioLabel}`;
    const infoButton = `<button class="mood-info" type="button" aria-label="${infoLabel}" aria-expanded="false" aria-controls="${titleId}">i</button>`;
    const popup = `<span class="mood-song-popup" id="${titleId}" role="tooltip" hidden>${escapeHtml(song.info || song.titolo)}</span>`;
    const heading = shortName
      ? `<div class="mood-player-heading">
        <strong>Mood Song</strong>
        <div class="mood-player-actions">${infoButton}${download}</div>
        ${popup}
      </div>` : "";
    return `<div class="mood-player" data-audio-label="${audioLabel}">
      ${heading}
      <button class="mood-play" type="button" aria-label="Riproduci ${audioLabel}"><span aria-hidden="true">▶</span></button>
      <div class="mood-player-controls">
        <input class="mood-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Avanzamento ${audioLabel}" disabled>
        <div class="mood-time"><span class="mood-current">0:00</span><span class="mood-total">0:00</span></div>
      </div>
      ${shortName ? "" : `<div class="ost-player-actions">${infoButton}${download}${popup}</div>`}
      <audio class="mood-audio" preload="metadata" src="${safeFile}"></audio>
    </div>`;
  }

  function createPlayerCard(player, options = {}) {
    if (!player?.nome) return "";

    const name = String(player.nome);
    const descriptions = Array.isArray(player.descrizione)
      ? player.descrizione
      : player.descrizione ? [player.descrizione] : [];
    const achievements = Array.isArray(player.imprese) ? player.imprese : [];
    const image = typeof player.immagine === "string" ? player.immagine.trim().replace(/\\/g, "/") : "";
    const variantImage = player.characterType === "PG" && player.hasVariant === true
      && typeof player.variantImage === "string" ? player.variantImage.trim().replace(/\\/g, "/") : "";
    const hasVariant = Boolean(image && variantImage);
    const variantClass = hasVariant ? " member-has-variant" : "";
    const position = player.portraitPositionX;
    const positionStyle = typeof position === "number" && Number.isFinite(position) && position >= 0 && position <= 100
      ? ` style="--portrait-position-x:${position}%"` : "";
    const variantButton = hasVariant
      ? `<button class="member-variant-toggle" type="button" aria-label="Variante di ${escapeHtml(name)}" aria-pressed="false" title="Mostra variante"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5 9a8 8 0 0 1 14-1l1 4M19 15a8 8 0 0 1-14 1l-1-4"/></svg></button>`
      : "";
    const statusClass = player.ALive === false ? " member-dead" : "";
    const playerClass = player.characterType === "PG" ? " member-player" : "";
    const playerName = playerClass ? String(player.playerName ?? "").trim() : "";
    const background = String(player.background ?? "").trim();
    const hasBackground = background && !/^(?:[-–—]+|n\s*[./]\s*d\.?|non disponibile)$/i.test(background);
    const backgroundRow = player.characterType !== "PG" || hasBackground
      ? `<div><dt>Background</dt><dd>${escapeHtml(background || "-")}</dd></div>`
      : "";
    const layoutClass = options.fullWidth || options.coordinator ? " member-fullwidth" : "";
    const coordinatorClass = options.coordinator ? " member-coordinator" : "";
    const imageMarkup = image
      ? `<img class="member-portrait" src="${escapeHtml(image)}" alt="Ritratto di ${escapeHtml(name)}" loading="lazy">`
      : `<i class="image-placeholder" role="img" aria-label="Ritratto non disponibile per ${escapeHtml(name)}"></i>`;
    const portraitFrame = markup => hasVariant
      ? `<div class="member-portrait-frame">${markup}${variantButton}</div>` : markup;
    if (player.simpleCard === true) {
      const subtitle = typeof player.sottotitolo === "string" ? player.sottotitolo.trim() : "";
      const simpleImage = image
        ? `<img class="simple-card-portrait" src="${escapeHtml(image)}" alt="Ritratto di ${escapeHtml(name)}" loading="lazy">`
        : `<i class="image-placeholder" role="img" aria-label="Ritratto non disponibile per ${escapeHtml(name)}"></i>`;
      return `<article class="member simple-card${layoutClass}${statusClass}${playerClass}${variantClass}" id="${escapeHtml(options.anchor || `personaggio-${slugify(name)}`)}"${positionStyle}>
        <header class="simple-card-heading">
          <h3 class="simple-card-name">${escapeHtml(name)}</h3>
          ${subtitle ? `<p class="simple-card-subtitle">${escapeHtml(subtitle)}</p>` : ""}
          ${playerName ? `<p class="simple-card-player">Giocatore: ${escapeHtml(playerName)}</p>` : ""}
        </header>
        ${portraitFrame(simpleImage)}
      </article>`;
    }
    const achievementMarkup = achievements.length
      ? `<div class="member-achievements"><h4>Imprese</h4><ul>${achievements.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul></div>`
      : "";

    return `<article class="member${layoutClass}${coordinatorClass}${statusClass}${playerClass}${variantClass}" id="${escapeHtml(options.anchor || `personaggio-${slugify(name)}`)}"${positionStyle}>
      ${portraitFrame(imageMarkup)}
      <div class="member-copy">
        <h3>${escapeHtml(name)}</h3>
        <dl class="member-facts">
          ${playerName ? `<div><dt>Giocatore</dt><dd>${escapeHtml(playerName)}</dd></div>` : ""}
          <div><dt>Classe</dt><dd>${formatClass(player.classe)}</dd></div>
          <div><dt>Razza</dt><dd>${escapeHtml(player.razza || "—")}</dd></div>
          ${backgroundRow}
        </dl>
        <div class="member-description">${descriptions.map(line => `<p>${escapeHtml(line)}</p>`).join("")}${renderAudioPlayer(player.song, { playerName: name })}</div>
      </div>
      ${achievementMarkup}
    </article>`;
  }

  function insertPlayerCard(container, player, options = {}) {
    if (!container) return null;
    const markup = createPlayerCard(player, options);
    if (!markup) return null;

    container.insertAdjacentHTML("beforeend", markup);
    const card = container.lastElementChild;
    const portrait = card.querySelector(".member-portrait, .simple-card-portrait");
    const toggle = card.querySelector(".member-variant-toggle");
    let showingVariant = false;
    function setVariant(show) {
      showingVariant = show;
      toggle?.setAttribute("aria-pressed", String(show));
      if (toggle) toggle.title = show ? "Mostra ritratto normale" : "Mostra variante";
      if (portrait) {
        portrait.alt = show ? `Variante di ${player.nome}` : `Ritratto di ${player.nome}`;
        portrait.src = String(show ? player.variantImage : player.immagine).trim().replace(/\\/g, "/");
      }
    }
    toggle?.addEventListener("click", () => setVariant(!showingVariant));
    if (portrait) {
      portrait.addEventListener("error", () => {
        if (showingVariant && toggle) {
          setVariant(false);
          toggle.disabled = true;
          toggle.title = "Variante non disponibile";
          return;
        }
        toggle?.remove();
        const placeholder = document.createElement("i");
        placeholder.className = "image-placeholder";
        placeholder.setAttribute("role", "img");
        placeholder.setAttribute("aria-label", `Ritratto non disponibile per ${player.nome}`);
        portrait.replaceWith(placeholder);
      });
    }
    return card;
  }

  function coordinatorOptions(options = {}) {
    return { ...options, fullWidth: true, coordinator: true };
  }

  function createCoordinatorCard(player, options = {}) {
    return createPlayerCard(player, coordinatorOptions(options));
  }

  function insertCoordinatorCard(container, player, options = {}) {
    return insertPlayerCard(container, player, coordinatorOptions(options));
  }

  window.renderLetherelAudioPlayer = renderAudioPlayer;
  window.createPlayerCard = createPlayerCard;
  window.insertPlayerCard = insertPlayerCard;
  window.createCoordinatorCard = createCoordinatorCard;
  window.insertCoordinatorCard = insertCoordinatorCard;
})();
