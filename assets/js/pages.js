(() => {
  const { escapeHtml } = window.LetherelShared;

  const { isVisible, showsMissionCharacters } = window.LetherelContent;

  function renderInfoPage(data) {
    const sections = Array.isArray(data.sections) ? data.sections : [];
    const contentMarkup = sections.map(section => {
      const subtitle = String(section?.subtitle || "").trim();
      const paragraphs = String(section?.paragraph || "").split(/\r?\n\s*\r?\n/).map(text => text.trim()).filter(Boolean);
      const paragraphMarkup = paragraphs.map(text => `<p>${escapeHtml(text)}</p>`).join("");
      const items = (Array.isArray(section?.list) ? section.list : []).map(item => {
        const text = String(typeof item === "string" ? item : item?.text || "").trim();
        if (!text) return "";

        const rawHref = String(typeof item === "object" ? item?.href || "" : "").trim();
        const href = /^(https?:\/\/|\.{1,2}\/|\/|#)/i.test(rawHref) ? rawHref : "";
        const external = /^https?:\/\//i.test(href);
        const label = escapeHtml(text);
        return `<li>${href ? `<a href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${label}</a>` : label}</li>`;
      }).join("");
      const listMarkup = items ? `<ul class="info-list">${items}</ul>` : "";

      if (!subtitle && !paragraphMarkup && !listMarkup) return "";
      return `<section class="info-subsection">${subtitle ? `<h3>${escapeHtml(subtitle)}</h3>` : ""}${paragraphMarkup}${listMarkup}</section>`;
    }).join("");

    return `<section class="page-intro"><div class="eyebrow">Regole del tavolo</div><h1 class="page-title">Info</h1><p class="page-lede">Regole e informazioni concordate per la campagna.</p></section><section class="info-section"><h2>${escapeHtml(String(data.title || "Regole aggiuntive"))}</h2>${contentMarkup || "<p>Le informazioni non sono disponibili.</p>"}</section>`;
  }

  function renderCalendarPage(data, adventureData) {
    const entries = (data.timeline || []).filter(item => item?.marker === "diamond" || item?.marker === "link");
    const adventureNames = new Map((adventureData?.adventures || []).filter(Boolean)
      .map(adventure => [adventure.id, adventure.title]));
    const weekdayFormat = new Intl.DateTimeFormat("it-IT", { weekday: "long", timeZone: "UTC" });
    const groupsByEntry = entries.map(item => window.LetherelCalendarSessions.readGroups(item).map(group => ({
      ...group,
      dates: [...new Set(group.dates.filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)))].sort()
    })));
    const datesByAdventure = new Map();
    for (const { adventureId, dates } of groupsByEntry.flat()) {
      if (!adventureId) continue;
      if (!datesByAdventure.has(adventureId)) datesByAdventure.set(adventureId, new Set());
      for (const date of dates) datesByAdventure.get(adventureId).add(date);
    }
    const numbersByAdventure = new Map([...datesByAdventure].map(([id, dates]) => [
      id, new Map([...dates].sort().map((date, index) => [date, index + 1]))
    ]));

    function renderSessionGroup({ adventureId, dates }) {
      if (!dates.length) return "";
      const adventure = adventureNames.get(adventureId) || "";
      const heading = adventure ? `<span class="calendar-session-adventure">${escapeHtml(adventure)}</span>` : "";
      const numbers = numbersByAdventure.get(adventureId);
      const rows = dates.map((date, index) => {
        const [year, month, day] = date.split("-");
        const realDate = new Date(`${date}T00:00:00Z`);
        const weekday = Number.isFinite(realDate.getTime()) ? weekdayFormat.format(realDate) : "";
        const label = weekday ? `${weekday[0].toLocaleUpperCase("it")}${weekday.slice(1)} ` : "";
        return `<li><strong>Sessione ${numbers?.get(date) ?? index + 1}:</strong> <time datetime="${date}">${label}<span>${day}/${month}/${year}</span></time></li>`;
      }).join("");
      return `<div class="calendar-session-block">${heading}<ol>${rows}</ol></div>`;
    }

    const timeline = entries.map((item, index) => {
      const sessions = groupsByEntry[index].map(renderSessionGroup).join("");
      const wrapEntry = markup => `<div class="calendar-entry">${markup}${sessions ? `<div class="calendar-sessions">${sessions}</div>` : ""}</div>`;
      const text = escapeHtml(String(item.text || ""));
      if (item.marker === "link") return wrapEntry(`<div class="calendar-connector"><em class="calendar-connector-label">${text}</em></div>`);

      const current = item.current === true;
      const description = String(item.description || "").trim();
      const descriptionMarkup = description
        ? `<span class="calendar-event-description">${escapeHtml(description).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")}</span>`
        : "";
      return wrapEntry(`<div class="calendar-event${current ? " calendar-event-current" : ""}"${current ? ' aria-current="date"' : ""}><span class="calendar-diamond" aria-hidden="true"></span><div class="calendar-event-copy"><div class="calendar-event-heading"><span class="calendar-event-date">${text}</span>${current ? `<span class="calendar-current-label"><span class="calendar-current-dot" aria-hidden="true"></span>${escapeHtml(data.currentLabel || "Tempo attuale")}</span>` : ""}</div>${descriptionMarkup}</div></div>`);
    }).join("");

    return `<article class="lore-copy"><h1>Calendario</h1><p>A Letherel il tempo si conta come nel mondo reale, fino alle settimane.</p><p>Le settimane sono raggruppate in 13 cicli lunari ogni anno, numerati in ordine: Prima Luna, Seconda Luna, Terza Luna, Quarta Luna, Quinta Luna, Sesta Luna, Settima Luna, Ottava Luna, Nona Luna, Decima Luna, Undicesima Luna, Penultima Luna e Ultima Luna.</p></article><section class="calendar-timeline" aria-label="Linea temporale">${timeline}</section>`;
  }

  const adventureAnchor = id => `avventura-${id}`;
  const soundtrackTitle = adventure => adventure ? `OST: ${adventure.title}` : "OST";

  function renderAdventurePage(data, participantHref = () => "") {
    const entries = Array.isArray(data.adventures) ? data.adventures.filter(adventure => adventure && isVisible(adventure)) : [];
    const cards = entries.map(adventure => {
      const artwork = adventure.artwork || {};
      const image = artwork.src
        ? `<img class="adventure-art" src="${escapeHtml(artwork.src)}" alt="${escapeHtml(artwork.alt || "")}" loading="lazy">`
        : `<div class="adventure-art image-placeholder" role="img" aria-label="Immagine non disponibile per ${escapeHtml(adventure.title || "avventura")}"></div>`;
      const participants = Array.isArray(adventure.participants) ? adventure.participants : [];
      const participantLines = ["PC", "NPC"].map(group => {
        const names = participants
          .filter(person => person?.group === group && String(person.name || "").trim())
          .map(person => {
            const name = escapeHtml(person.name);
            const label = person.inactive ? `<s>${name}</s>` : name;
            const href = person.characterRef ? participantHref(person.characterRef, adventure.id) : "";
            if (href === null) return "";
            return href ? `<a class="adventure-participant-link" href="${escapeHtml(href)}">${label}</a>` : label;
          }).filter(Boolean);
        return names.length ? `<li><strong>${group}:</strong> ${names.join(", ")}</li>` : "";
      }).filter(Boolean);
      const participantsMarkup = participantLines.length ? `<h3>Partecipanti:</h3><ul>${participantLines.join("")}</ul>` : "";
      const subtitle = String(adventure.subtitle || "").trim();
      const hasId = typeof adventure.id === "string" && adventure.id.trim();
      const soundtrackLink = hasId && Array.isArray(adventure.soundtrack)
        ? `<a class="button secondary" href="#ost/${encodeURIComponent(adventure.id)}">OST</a>` : "";
      const npcLink = hasId && showsMissionCharacters(adventure)
        ? `<a class="button secondary" href="#personaggi/${encodeURIComponent(window.LetherelCharacterMissions.anchorFor(adventure.id))}">Altri NPC</a>` : "";
      const actions = soundtrackLink || npcLink
        ? `<div class="adventure-npc-action">${soundtrackLink}${npcLink}</div>` : "";
      const detail = (label, value) => String(value ?? "").trim() ? `<p><strong>${label}:</strong> ${escapeHtml(value)}</p>` : "";
      const players = Array.isArray(adventure.players) ? adventure.players.filter(Boolean) : [];
      const playersMarkup = players.length ? `<div class="adventure-players"><strong>Giocatori</strong><span>${players.map(escapeHtml).join(", ")}</span></div>` : "";

      const anchor = typeof adventure.id === "string" && adventure.id.trim()
        ? ` id="${escapeHtml(adventureAnchor(adventure.id))}"`
        : "";
      return `<article class="adventure-entry"${anchor}>${image}<div class="adventure-details"><h2><span>${escapeHtml(adventure.title || "Avventura")}</span>${subtitle ? `<small>(${escapeHtml(subtitle)})</small>` : ""}</h2>${participantsMarkup}${actions}${detail("Contraente", adventure.contractor)}${detail("Ricompensa", adventure.reward)}${detail("Sessioni", adventure.sessions)}${detail("Note", adventure.notes)}${playersMarkup}</div></article>`;
    }).join("");

    return `<section class="page-intro"><div class="eyebrow">${escapeHtml(data.district || "Distretto Rovere")}</div><h1 class="page-title">${escapeHtml(data.title || "Avventure")}</h1></section>${cards || '<p class="empty-state">Nessuna avventura pubblicata.</p>'}`;
  }

  function renderSoundtrackPage(adventure) {
    const tracks = adventure?.soundtrack.filter(track => track?.titolo && track?.file) || [];
    const back = adventure ? `#avventure/${encodeURIComponent(adventureAnchor(adventure.id))}` : "#avventure";
    return `<section class="page-intro"><h1 class="page-title">${escapeHtml(soundtrackTitle(adventure))}</h1>
      <div class="page-actions"><a class="button secondary" href="${back}">Torna alle avventure</a></div></section>
      ${tracks.length ? `<ul class="ost-tracks">${tracks.map((track, index) => `<li class="ost-track">
        <strong>${escapeHtml(track.titolo)}</strong>${window.renderLetherelAudioPlayer(track, { infoId: `ost-track-info-${index + 1}` })}
      </li>`).join("")}</ul>` : `<p class="empty-state">${adventure ? "Nessun brano aggiunto." : "Colonna sonora non disponibile."}</p>`}`;
  }

  function renderPlacesPage(places) {
    const zones = new Map();
    for (const place of places) {
      if (!zones.has(place.zone)) zones.set(place.zone, []);
      zones.get(place.zone).push(place);
    }
    const columns = [...zones].map(([zone, entries]) => {
      const split = Math.ceil(entries.length / 2);
      const sides = entries.length === 1 ? [entries] : [entries.slice(0, split), entries.slice(split)];
      const links = sides.map(side => `<div class="influence-side">${side.map(place =>
        `<a class="button influence-place-button" href="#${encodeURIComponent(place.id)}">${escapeHtml(place.name)}</a>`
      ).join("")}</div>`).join("");
      return `<section class="influence-column"><h2>${escapeHtml(zone)}</h2><div class="influence-sides${entries.length === 1 ? " single" : ""}">${links}</div></section>`;
    }).join("");
    return `<article class="world-map-page luoghi-world"><section class="page-intro"><div class="eyebrow">Il Mondo</div><h1 class="page-title">Luoghi del mondo</h1><p class="page-lede">Atlante dei luoghi di Letherel.</p></section><div class="luoghi-map" data-interactive-map></div><div class="influence-grid">${columns}</div></article>`;
  }

  function renderPlaceAdventureLinks(ids, adventures) {
    if (!Array.isArray(ids) || !ids.length) return "";
    const visible = new Map(adventures.filter(adventure => adventure?.id && isVisible(adventure))
      .map(adventure => [adventure.id, adventure]));
    const links = [...new Set(ids)].map(id => {
      const adventure = visible.get(id);
      if (!adventure) return "";
      const href = `#avventure/${encodeURIComponent(adventureAnchor(id))}`;
      return `<li><a href="${href}">${escapeHtml(adventure.title || "Avventura")}</a></li>`;
    }).join("");
    return links
      ? `<nav class="place-adventures" aria-label="Avventure collegate"><h2>Avventure collegate</h2><ul>${links}</ul></nav>`
      : "";
  }

  function renderPlacePage(place, renderItem, adventures = []) {
    const population = Number.isSafeInteger(place.population) && place.population >= 0
      ? `≈\u00a0${place.population.toLocaleString("it-IT", { useGrouping: "always" })}`
      : "";
    const factEntries = [
      ["Popolazione", population],
      ["Razze", place.races],
      ["Autorità locale", place.authority],
      ["Attività e risorse", place.activitiesAndResources],
      ["Portale più vicino", place.nearestPortal]
    ].map(([label, value]) => {
      const text = typeof value === "string" ? value.trim() : "";
      return text ? `<div><dt>${label}</dt><dd>${escapeHtml(text)}</dd></div>` : "";
    }).join("");
    const facts = factEntries ? `<dl class="place-facts">${factEntries}</dl>` : "";
    const paragraphs = typeof place.description === "string"
      ? place.description.split(/\r?\n\s*\r?\n/).map(paragraph => paragraph.trim()).filter(Boolean)
      : [];
    const description = paragraphs.length
      ? `<div class="place-description">${paragraphs.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join("")}</div>`
      : "";

    const imagePath = typeof place.image === "string" ? place.image.replace(/\\/g, "/") : "";
    const image = /^\.\/(?!\/)/.test(imagePath)
      ? `<img class="lore-inline-image lore-inline-image-full nest-map" src="${escapeHtml(imagePath)}" alt="${escapeHtml(place.name)}" loading="lazy">`
      : "";
    const characters = Array.isArray(place.characters) && place.characters.length
      ? '<section class="rank-block place-characters" hidden><h2 class="rank-title">Personaggi</h2><div class="simple-card-grid" data-place-characters></div></section>'
      : "";
    const items = (Array.isArray(place.items) ? place.items : []).filter(item => item?.data?.name);
    const knownItems = items.length
      ? `<section class="rank-block place-items"><h2 class="rank-title">Oggetti Noti</h2><div class="cassa-card-grid">${items.map(renderItem).join("")}</div></section>`
      : "";
    return `<article class="world-map-page place-page">
      <section class="page-intro">
        <div class="eyebrow">${escapeHtml(place.zone)}</div>
        <h1 class="page-title">${escapeHtml(place.name)}</h1>
        ${facts}${description}${renderPlaceAdventureLinks(place.adventureIds, adventures)}
      </section>
      ${image}${characters}${knownItems}
    </article>`;
  }

  window.LetherelSitePages = { renderInfoPage, renderCalendarPage, renderAdventurePage, renderSoundtrackPage, soundtrackTitle, renderPlacesPage, renderPlacePage };
})();
