(() => {
  const { escapeHtml } = window.LetherelShared;
  const { isVisible } = window.LetherelContent;
  const { assignmentIds } = window.LetherelCharacterMissions;
  const nameKey = value => String(value ?? "").toLocaleLowerCase("it").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  const imagePath = value => {
    const path = String(value ?? "").trim().replace(/\\/g, "/");
    return /^\.\/(?!\/)/.test(path) ? path : "";
  };
  const adventureHref = id => `#avventure/${encodeURIComponent(`avventura-${id}`)}`;

  function profileAnchors(profiles) {
    const anchors = new Map();
    const used = new Set();
    for (const profile of profiles) {
      if (typeof profile?.name !== "string") continue;
      const key = nameKey(profile.name);
      if (!key || anchors.has(key)) continue;
      const slug = key.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
      const base = slug ? `player-${slug}` : "player";
      let anchor = base;
      for (let number = 2; used.has(anchor); number++) anchor = `${base}-${number}`;
      used.add(anchor);
      anchors.set(key, anchor);
    }
    return anchors;
  }

  function collect(profiles, entries, register, { includeHidden = false } = {}) {
    const players = new Map();
    const add = name => {
      if (typeof name !== "string") return null;
      const key = nameKey(name);
      if (!key) return null;
      if (!players.has(key)) players.set(key, { name: name.trim(), image: "", characters: [] });
      return players.get(key);
    };
    for (const profile of profiles) {
      const player = add(profile?.name);
      if (player) player.image = imagePath(profile.image);
    }

    const adventures = register.adventures.filter(adventure => adventure?.id
      && (includeHidden || isVisible(adventure)));
    for (const { file, data: card } of entries) {
      if (card?.characterType !== "PG" || !card.nome) continue;
      if (!includeHidden && !isVisible(card) && card.showInPlayersWhenHidden !== true) continue;
      const player = add(card.playerName);
      if (!player) continue;
      const name = nameKey(card.nome);
      const assigned = assignmentIds(card);
      const appearances = adventures.filter(adventure => assigned.includes(adventure.id)
        || (Array.isArray(adventure.participants) && adventure.participants.some(person =>
          person?.group === "PC" && (person.characterRef ? person.characterRef === file : nameKey(person.name) === name))));
      player.characters.push({ file, card, adventures: appearances });
    }
    return [...players.values()].sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
  }

  function profilePortrait(player, prefix = "./") {
    const image = imagePath(player.image);
    const initials = player.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toLocaleUpperCase("it");
    return image
      ? `<img class="player-profile-image" src="${escapeHtml(prefix + image.slice(2))}" alt="Ritratto di ${escapeHtml(player.name)}" loading="lazy">`
      : `<span class="player-profile-initials" aria-hidden="true">${escapeHtml(initials)}</span>`;
  }

  function headshot(card, prefix = "./") {
    const crop = typeof card.headshot === "string" && /^data:image\/(?:webp|png);base64,/.test(card.headshot)
      ? card.headshot : "";
    const image = imagePath(card.immagine);
    const source = crop || (image ? prefix + image.slice(2) : "");
    const statusClass = card.ALive === false ? " player-pg-headshot-dead" : "";
    return source
      ? `<img class="player-pg-headshot${statusClass}" src="${escapeHtml(source)}" alt="" loading="lazy">`
      : '<span class="player-pg-headshot player-pg-placeholder" aria-hidden="true">♧</span>';
  }

  function characterHeading(card, { admin = false } = {}) {
    const details = [card.razza, card.classe].map(value => String(value ?? "").trim()).filter(Boolean);
    return `<span class="player-pg-heading">
      <span class="player-pg-name">${escapeHtml(card.nome)}</span>
      ${details.length ? `<span class="player-pg-details">${details.map(escapeHtml).join(" · ")}</span>` : ""}
      ${card.ALive === false ? '<span class="player-pg-deceased">Deceduto</span>' : ""}
      ${admin && !isVisible(card) ? '<small>Scheda nascosta</small>' : ""}
    </span>`;
  }

  function adventureList(adventures, { admin = false } = {}) {
    if (!adventures.length) return '<p class="player-pg-empty">Nessuna avventura registrata.</p>';
    return `<ul class="player-pg-adventures">${adventures.map(adventure => {
      const name = escapeHtml(adventure.title || "Avventura");
      const hidden = !isVisible(adventure);
      const artwork = imagePath(adventure.artwork?.src);
      const thumbnail = artwork
        ? `<img class="player-adventure-thumb" src="${escapeHtml(admin ? "../" + artwork.slice(2) : artwork)}" alt="" width="34" height="34" loading="lazy">`
        : '<span class="player-adventure-thumb player-pg-placeholder" aria-hidden="true">◈</span>';
      const label = `${thumbnail}<span class="player-adventure-title">${name}${hidden ? " <small>(nascosta)</small>" : ""}</span>`;
      const link = `${admin ? "../index.html" : ""}${adventureHref(adventure.id)}`;
      return `<li>${hidden ? `<span class="player-adventure">${label}</span>`
        : `<a class="player-adventure" href="${escapeHtml(link)}">${label}</a>`}</li>`;
    }).join("")}</ul>`;
  }

  function render(players, pgHref, anchors) {
    return `<section class="page-intro">
      <h1 class="page-title">Players</h1>
      <p class="page-lede">Qui sono presentati i giocatori della confraternita, presentati in ordine alfabetico</p>
    </section>${
      players.length ? `<div class="player-directory">${players.map(player => {
        const anchor = anchors.get(nameKey(player.name));
        return `
        <article class="member member-player player-profile"${anchor ? ` id="${escapeHtml(anchor)}"` : ""}>
          <div class="player-profile-portrait">${profilePortrait(player)}</div>
          <div class="member-copy">
            <h2>${escapeHtml(player.name)}</h2>
            <h3>Personaggi</h3>
            ${player.characters.length ? `<ul class="player-pg-list">${player.characters.map(({ card, adventures }) => {
              const href = pgHref(card);
              const heading = headshot(card) + characterHeading(card);
              const row = href ? `<a class="player-pg-link" href="${escapeHtml(href)}">${heading}</a>`
                : `<span class="player-pg-link">${heading}</span>`;
              return `<li class="player-pg">${row}${adventureList(adventures)}</li>`;
            }).join("")}</ul>`
              : '<p class="player-pg-empty">Nessun personaggio visibile.</p>'}
          </div>
        </article>`;
      }).join("")}</div>` : '<p class="empty-state">Nessun player pubblicato.</p>'}`;
  }

  window.LetherelPlayerDirectory = { nameKey, imagePath, profileAnchors, collect, profilePortrait, headshot, characterHeading, adventureList, render };
})();
