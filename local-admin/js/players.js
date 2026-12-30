(() => {
  const { documents, characterPath, isVisible } = window.LetherelContent;
  const { escapeHtml } = window.LetherelShared;
  const visibilityButton = window.LetherelVisibilityButton;
  const rosterPath = documents.roster.path;
  const { collect, assignmentIds, sortCharacters } = window.LetherelCharacterMissions;
  const { normalize, saveCharacter, removeCharacter } = window.LetherelCharacterStore;
  const form = document.getElementById("player-form");
  const list = document.getElementById("player-list");
  const count = document.getElementById("player-count");
  const message = document.getElementById("player-message");
  const formTitle = document.getElementById("player-form-title");
  const formKicker = document.getElementById("player-form-kicker");
  const submitButton = document.getElementById("player-submit");
  const cancelButton = document.getElementById("player-cancel");
  const simpleCardToggle = form.elements.namedItem("simpleCard");
  const subtitleInput = form.elements.namedItem("sottotitolo");
  const visibilityInput = form.elements.namedItem("visible");
  const characterTypeInput = form.elements.namedItem("characterType");
  const playerNameInput = form.elements.namedItem("playerName");
  const playerNameField = document.getElementById("player-name-field");
  const variantToggle = form.elements.namedItem("hasVariant");
  const variantField = document.getElementById("player-has-variant-field");
  const variantImageField = document.getElementById("player-variant-image-field");
  const variantImageInput = form.elements.namedItem("variantImage");
  const portraitPositionInput = form.elements.namedItem("portraitPositionX");
  const classInput = form.elements.namedItem("classe");
  const raceInput = form.elements.namedItem("razza");
  const optionalLabels = form.querySelectorAll("[data-pg-optional]");
  const showInPlayersInput = form.elements.namedItem("showInPlayersWhenHidden");
  const showInPlayersField = document.getElementById("player-show-in-players-field");
  const destination = form.elements.namedItem("destinazione");
  const rankInput = form.elements.namedItem("rango");
  const rankField = document.getElementById("player-rank-field");
  const extraMissions = document.getElementById("player-other-missions");
  const missionCheckboxes = extraMissions.querySelector("div");
  const importInput = document.getElementById("player-import");
  const fullCardFields = [...form.querySelectorAll("[data-full-card-field]")];
  let roster = {};
  let players = [];
  let editingFile = null;
  let editingSnapshot;
  let adventures;
  let missions = [];

  function lines(value) {
    return String(value ?? "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  }

  function setMessage(text, kind = "") {
    message.textContent = text;
    message.dataset.kind = kind;
  }

  function syncSimpleCardFields() {
    const assignedToMission = Boolean(destination.value);
    const compactMission = assignedToMission && characterTypeInput.value !== "PG";
    const simple = compactMission || simpleCardToggle.checked;
    simpleCardToggle.closest("label").hidden = compactMission;
    rankField.hidden = assignedToMission;
    rankInput.disabled = assignedToMission;
    fullCardFields.forEach(field => {
      field.hidden = simple;
      field.querySelectorAll("input, select, textarea, button").forEach(control => { control.disabled = simple; });
    });
  }

  function syncPlayerFields() {
    const isPlayer = characterTypeInput.value === "PG";
    playerNameField.hidden = !isPlayer;
    playerNameInput.disabled = !isPlayer;
    showInPlayersField.hidden = !isPlayer;
    showInPlayersInput.disabled = !isPlayer;
    classInput.required = !isPlayer;
    raceInput.required = !isPlayer;
    optionalLabels.forEach(label => { label.hidden = !isPlayer; });
    syncVariantFields();
  }

  function syncVariantFields() {
    const isPlayer = characterTypeInput.value === "PG";
    const enabled = isPlayer && variantToggle.checked;
    variantField.hidden = !isPlayer;
    variantToggle.disabled = !isPlayer;
    variantImageField.hidden = !enabled;
    variantImageInput.disabled = !enabled;
  }

  function selectedMissionIds() {
    if (!destination.value) return [];
    return [destination.value, ...Array.from(missionCheckboxes.querySelectorAll("input:checked"), input => input.value)];
  }

  function renderExtraMissions(selected = []) {
    const available = missions.filter(mission => mission.id !== destination.value);
    extraMissions.hidden = !destination.value || !available.length;
    missionCheckboxes.replaceChildren();
    if (extraMissions.hidden) return;
    for (const { id, title } of available) {
      const label = document.createElement("label");
      label.className = "alive-toggle";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = id;
      checkbox.checked = selected.includes(id);
      label.append(checkbox, document.createTextNode(title));
      missionCheckboxes.append(label);
    }
  }

  function renderDestinations(selected = []) {
    missions = collect(adventures);
    destination.replaceChildren(new Option("Distretto Rovere", ""));
    if (missions.length) {
      const group = document.createElement("optgroup");
      group.label = "Avventure";
      for (const { id, title } of missions) group.append(new Option(title, id));
      destination.append(group);
    }
    const availableIds = selected?.filter(id => missions.some(mission => mission.id === id)) || [];
    if (selected === null || (selected.length && !availableIds.length)) {
      destination.selectedIndex = -1;
    } else {
      destination.value = availableIds[0] || "";
    }
    renderExtraMissions(availableIds.slice(1));
    syncSimpleCardFields();
  }

  function rankLabel(rank) {
    return rank === "0" ? "Rango 0, Affiliati" : `Rango ${rank}`;
  }

  function rankOf(name) {
    return Object.entries(roster).find(([, names]) => names.some(item => normalize(item) === normalize(name)))?.[0] || "?";
  }

  function orderedMissionCards(id, npcOrder) {
    const assigned = players.map(player => player.data).filter(card => assignmentIds(card).includes(id));
    return sortCharacters(assigned, npcOrder);
  }

  async function load() {
    const selected = destination.selectedIndex < 0 ? null : selectedMissionIds();
    const catalog = LocalRepository.catalog;
    const [characters, nextRoster, nextAdventures] = await Promise.all([
      catalog.characters(), catalog.read("roster"), catalog.read("adventures")
    ]);
    const unreadable = characters.entries.find(entry => entry.error);
    if (unreadable) throw unreadable.error;
    players = characters.entries;
    roster = nextRoster;
    adventures = nextAdventures;
    renderDestinations(selected);
    render();
  }

  function renderRecord({ file, data }, placement, moveControls = "") {
    const name = escapeHtml(data.nome || file);
    const type = ["PG", "NPC"].includes(data.characterType) ? `${data.characterType} · ` : "";
    return `<article class="record-row">
      <div class="record-copy"><strong>${name}</strong><small>${type}${escapeHtml(placement)} · ${escapeHtml(file)}</small></div>
      <div class="record-actions">${moveControls}
        ${visibilityButton(data, data.nome || file, "data-toggle-player", file)}
        <button type="button" class="record-action" data-edit-player="${escapeHtml(file)}" aria-label="Modifica ${name}" title="Modifica">✎</button>
        <button type="button" class="record-action danger" data-remove-player="${escapeHtml(file)}" aria-label="Rimuovi ${name}" title="Rimuovi">×</button>
      </div>
    </article>`;
  }

  function render() {
    count.textContent = String(players.length);
    if (!players.length) {
      list.innerHTML = '<p class="empty-state">Nessun personaggio nel manifest.</p>';
      return;
    }
    const playerByName = new Map(players.map(player => [normalize(player.data.nome), player]));
    const listedFiles = new Set();
    const sections = Object.entries(roster).sort(([left], [right]) => Number(left) - Number(right)).map(([rank, names]) => {
      const rows = (Array.isArray(names) ? names : []).map((name, index) => {
        const player = playerByName.get(normalize(name));
        if (!player) return `<article class="record-row record-row-missing"><div class="record-copy"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(rankLabel(rank))} · JSON non trovato</small></div></article>`;
        listedFiles.add(player.file);
        const controls = `<button type="button" class="record-action" data-move-player="${escapeHtml(player.file)}" data-player-rank="${escapeHtml(rank)}" data-delta="-1" aria-label="Sposta ${escapeHtml(name)} su" title="Sposta su" ${index === 0 ? "disabled" : ""}>↑</button><button type="button" class="record-action" data-move-player="${escapeHtml(player.file)}" data-player-rank="${escapeHtml(rank)}" data-delta="1" aria-label="Sposta ${escapeHtml(name)} giù" title="Sposta giù" ${index === names.length - 1 ? "disabled" : ""}>↓</button>`;
        return renderRecord(player, rankLabel(rank), controls);
      }).join("");
      if (!rows) return "";
      const heading = rank === "3" ? "Coordinatore · Rango 3" : rankLabel(rank);
      return `<section class="record-section"><h4>${escapeHtml(heading)}</h4><div class="record-section-list">${rows}</div></section>`;
    }).join("");
    const missionSections = missions.map(({ id, title, npcOrder }) => {
      const cards = orderedMissionCards(id, npcOrder);
      if (!cards.length) return "";
      const rows = cards.map((card, index) => {
        const player = playerByName.get(normalize(card.nome));
        listedFiles.add(player.file);
        const controls = [[-1, "su", "↑"], [1, "giù", "↓"]].map(([delta, label, arrow]) => {
          const target = index + delta;
          return `<button type="button" class="record-action" data-move-player="${escapeHtml(player.file)}" data-player-mission="${escapeHtml(id)}" data-delta="${delta}" aria-label="Sposta ${escapeHtml(card.nome)} ${label}" title="Sposta ${label}" ${target < 0 || target >= cards.length ? "disabled" : ""}>${arrow}</button>`;
        }).join("");
        return renderRecord(player, title, controls);
      }).join("");
      return `<section class="record-section"><h4>${escapeHtml(title)}</h4><div class="record-section-list">${rows}</div></section>`;
    }).join("");
    const unassigned = players.filter(player => !listedFiles.has(player.file)).map(player => {
      const missing = assignmentIds(player.data);
      return renderRecord(player, missing.length ? `Avventure assenti (${missing.join(", ")})` : "Non assegnato");
    }).join("");
    list.innerHTML = `${sections}${missionSections}${unassigned ? `<section class="record-section"><h4>Personaggi non assegnati</h4><div class="record-section-list">${unassigned}</div></section>` : ""}`;
  }

  function resetEditor() {
    editingFile = null;
    editingSnapshot = undefined;
    form.reset();
    syncPlayerFields();
    renderDestinations();
    formTitle.textContent = "Aggiungi personaggio";
    formKicker.textContent = "Nuova scheda";
    submitButton.textContent = "Crea scheda";
    cancelButton.hidden = true;
  }

  function populateFields(player) {
    form.elements.namedItem("nome").value = player.nome || "";
    subtitleInput.value = player.sottotitolo || "";
    visibilityInput.checked = isVisible(player);
    characterTypeInput.value = ["PG", "NPC"].includes(player.characterType) ? player.characterType : "";
    playerNameInput.value = player.playerName || "";
    showInPlayersInput.checked = player.showInPlayersWhenHidden === true;
    syncPlayerFields();
    form.elements.namedItem("rango").value = rankOf(player.nome) === "?" ? "1" : rankOf(player.nome);
    classInput.value = player.classe || "";
    raceInput.value = player.razza || "";
    form.elements.namedItem("background").value = player.background || "";
    form.elements.namedItem("descrizione").value = (Array.isArray(player.descrizione) ? player.descrizione : [player.descrizione || ""]).join("\n");
    form.elements.namedItem("immagine").value = player.immagine || "";
    portraitPositionInput.value = player.portraitPositionX ?? "";
    variantToggle.checked = player.hasVariant === true;
    variantImageInput.value = player.variantImage || "";
    syncVariantFields();
    form.elements.namedItem("imprese").value = (Array.isArray(player.imprese) ? player.imprese : []).join("\n");
    form.elements.namedItem("song-titolo").value = player.song?.titolo || "";
    form.elements.namedItem("song-file").value = player.song?.file || "";
    form.elements.namedItem("ALive").checked = player.ALive !== false;
    simpleCardToggle.checked = player.simpleCard === true;
    renderDestinations(assignmentIds(player));
  }

  function edit(file) {
    const current = players.find(player => player.file === file);
    if (!current) return;
    const player = current.data;
    editingFile = file;
    editingSnapshot = player;
    populateFields(player);
    formTitle.textContent = `Modifica ${player.nome}`;
    formKicker.textContent = "Scheda esistente";
    submitButton.textContent = "Salva modifiche";
    cancelButton.hidden = false;
    setMessage("Modifica i campi e salva per aggiornare la scheda esistente.");
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function importPlayer() {
    const file = importInput.files[0];
    if (!file) return;
    importInput.value = "";
    try {
      const player = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
      if (typeof player?.nome !== "string" || !player.nome.trim()) {
        throw new Error("Il JSON deve contenere il campo nome.");
      }
      if (!("simpleCard" in player) && !player.classe && !player.razza) player.simpleCard = true;
      const existing = players.find(item => normalize(item.data.nome) === normalize(player.nome));
      if (existing) {
        edit(existing.file);
        if (!Object.hasOwn(player, "missionIds")) player.missionIds = assignmentIds(existing.data);
        for (const field of ["visible", "characterType", "playerName", "showInPlayersWhenHidden", "ALive"]) {
          if (!Object.hasOwn(player, field)) player[field] = existing.data[field];
        }
      } else resetEditor();
      populateFields(player);
      setMessage("Scheda importata nel modulo. Scegli la destinazione e salva.", "success");
    } catch (error) {
      setMessage(`Importazione non riuscita: ${error.message}`, "error");
    }
  }

  function buildPlayer(values, missionIds, previous) {
    const fieldValue = name => String(values.get(name) ?? form.elements.namedItem(name)?.value ?? "").trim();
    const simpleCard = simpleCardToggle.checked;
    const nome = String(values.get("nome") || "").trim();
    const immagine = String(values.get("immagine") || "").trim().replace(/\\/g, "/");
    const positionValue = portraitPositionInput.value.trim();
    const position = positionValue === "" ? null : Number(positionValue);
    if (position !== null && (!Number.isFinite(position) || position < 0 || position > 100)) {
      throw new Error("La posizione del ritratto deve essere compresa tra 0 e 100.");
    }
    const portraitPosition = position === null ? {} : { portraitPositionX: position };
    const sottotitolo = fieldValue("sottotitolo");
    const visibility = { visible: visibilityInput.checked, characterType: characterTypeInput.value };
    const isPlayer = visibility.characterType === "PG";
    const hasVariant = isPlayer && variantToggle.checked;
    const variantImage = hasVariant ? variantImageInput.value.trim().replace(/\\/g, "/") : "";
    if (hasVariant && !variantImage) throw new Error("Scegli un'immagine per la variante del PG.");
    const variant = isPlayer ? { hasVariant, ...(hasVariant ? { variantImage } : {}) } : {};
    const ALive = form.elements.namedItem("ALive").checked;
    const playerName = isPlayer ? playerNameInput.value.trim() : "";
    const headshot = isPlayer && previous?.headshot ? { headshot: previous.headshot } : {};
    const showInPlayers = isPlayer && showInPlayersInput.checked;
    const classe = classInput.value.trim();
    const razza = raceInput.value.trim();
    if ((simpleCard || missionIds.length) && !immagine) throw new Error("Scegli un'immagine per la scheda.");
    if (simpleCard || (missionIds.length && !isPlayer)) {
      const card = missionIds.length
        ? { ...(previous || { simpleCard: true }), nome, immagine, missionIds }
        : { nome, simpleCard: true, immagine };
      delete card.hasVariant;
      delete card.variantImage;
      delete card.portraitPositionX;
      Object.assign(card, variant, portraitPosition);
      if (sottotitolo) card.sottotitolo = sottotitolo;
      else delete card.sottotitolo;
      if (playerName) card.playerName = playerName;
      else delete card.playerName;
      if (showInPlayers) card.showInPlayersWhenHidden = true;
      else delete card.showInPlayersWhenHidden;
      if (isPlayer) Object.assign(card, { simpleCard: true, classe, razza });
      return { ...card, ...headshot, ...visibility, ALive };
    }
    const songTitle = fieldValue("song-titolo");
    const songFile = fieldValue("song-file");
    if (Boolean(songTitle) !== Boolean(songFile)) {
      throw new Error("Per la Mood Song inserisci il titolo e scegli un file audio.");
    }
    return {
      nome,
      ...visibility,
      ...variant,
      ...portraitPosition,
      ...(playerName ? { playerName } : {}),
      ...headshot,
      ...(showInPlayers ? { showInPlayersWhenHidden: true } : {}),
      ...(sottotitolo ? { sottotitolo } : {}),
      ...(missionIds.length ? { missionIds } : {}),
      ALive,
      simpleCard: false,
      classe,
      razza,
      background: fieldValue("background"),
      descrizione: lines(fieldValue("descrizione")),
      immagine,
      imprese: lines(fieldValue("imprese")),
      song: songTitle && songFile ? { titolo: songTitle, file: songFile } : null
    };
  }

  async function save(event) {
    event.preventDefault();
    if (submitButton.disabled) return;
    submitButton.disabled = true;
    setMessage("");
    try {
      if (destination.selectedIndex < 0) throw new Error("Scegli Distretto Rovere o un'avventura registrata.");
      const values = new FormData(form);
      const previous = editingFile ? players.find(item => item.file === editingFile) : null;
      if (editingFile && !previous) throw new Error("La scheda da modificare non è più nell’elenco. Ricarica i dati.");
      const missionIds = selectedMissionIds();
      const player = buildPlayer(values, missionIds, previous?.data);
      const name = player.nome;
      const rank = missionIds.length ? null : String(values.get("rango") || "1");
      await saveCharacter(player, rank, editingFile, editingSnapshot);
      resetEditor();
      const placement = missionIds.length ? "alle missioni selezionate" : `al ${rankLabel(rank)}`;
      setMessage(previous ? `${name} aggiornato.` : `${name} aggiunto ${placement}.`, "success");
      await load();
    } catch (error) {
      setMessage(`Salvataggio non completato: ${error.message}`, "error");
    } finally {
      submitButton.disabled = false;
    }
  }

  async function remove(file) {
    const player = players.find(item => item.file === file);
    if (!player || !window.confirm(`Rimuovere ${player.data.nome} dall'archivio e cancellare ${file}? Immagine e audio resteranno nella cartella.`)) return;
    submitButton.disabled = true;

    try {
      await removeCharacter(file);
      if (editingFile === file) resetEditor();
      setMessage(`${player.data.nome} rimosso dall'archivio.`, "success");
      await load();
    } catch (error) {
      setMessage(`Rimozione non completata: ${error.message}`, "error");
    } finally {
      submitButton.disabled = false;
    }
  }

  async function move(file, rank, delta) {
    const player = players.find(item => item.file === file);
    if (!player) return;
    try {
      const nextRoster = await LocalRepository.serialize(async () => {
        const current = await LocalRepository.catalog.read("roster");
        const names = Array.isArray(current[rank]) ? [...current[rank]] : null;
        if (!names) return null;
        const index = names.findIndex(name => normalize(name) === normalize(player.data.nome));
        const target = index + delta;
        if (index < 0 || target < 0 || target >= names.length) return null;
        [names[index], names[target]] = [names[target], names[index]];
        const updated = { ...current, [rank]: names };
        await LocalRepository.writeJson(rosterPath, updated);
        return updated;
      });
      if (!nextRoster) return;
      roster = nextRoster;
      render();
      setMessage(`${player.data.nome} spostato nella sezione ${rankLabel(rank)}.`, "success");
    } catch (error) {
      setMessage(`Riordino non completato: ${error.message}`, "error");
    }
  }

  async function moveInMission(file, id, delta) {
    const player = players.find(item => item.file === file);
    if (!player) return;
    submitButton.disabled = true;
    try {
      let mission;
      let moved = false;
      const updated = await LocalRepository.updateAdventures(current => {
        mission = collect({ adventures: current }).find(item => item.id === id);
        if (!mission) throw new Error("L'avventura non è più nel registro.");
        const names = orderedMissionCards(id, mission.npcOrder).map(card => card.nome);
        const index = names.indexOf(player.data.nome);
        const target = index + delta;
        if (index < 0 || target < 0 || target >= names.length) return null;
        [names[index], names[target]] = [names[target], names[index]];
        moved = true;
        return current.map(adventure => adventure.id === id ? { ...adventure, npcOrder: names } : adventure);
      });
      if (!moved) return;
      adventures = updated;
      missions = collect(updated);
      render();
      const movedRow = list.querySelector(`[data-player-mission="${CSS.escape(id)}"][data-move-player="${CSS.escape(file)}"][data-delta="${delta}"]:not(:disabled)`)
        || list.querySelector(`[data-player-mission="${CSS.escape(id)}"][data-move-player="${CSS.escape(file)}"]:not(:disabled)`);
      movedRow?.focus();
      setMessage(`${player.data.nome} spostato in ${mission.title}.`, "success");
    } catch (error) {
      setMessage(`Riordino non completato: ${error.message}`, "error");
    } finally {
      submitButton.disabled = false;
    }
  }

  async function toggleVisibility(button) {
    const file = button.dataset.togglePlayer;
    const player = players.find(item => item.file === file);
    if (!player) return;
    submitButton.disabled = true;
    try {
      const path = characterPath(file);
      const updated = await LocalRepository.serialize(async () => {
        const current = await LocalRepository.readJson(path);
        const next = { ...current, visible: !isVisible(current) };
        await LocalRepository.writeJson(path, next);
        return next;
      });
      const visible = updated.visible;
      player.data = updated;
      if (editingFile === file) {
        visibilityInput.checked = visible;
        editingSnapshot = { ...editingSnapshot, visible };
      }
      const buttons = [...list.querySelectorAll("[data-toggle-player]")].filter(item => item.dataset.togglePlayer === file);
      const index = buttons.indexOf(button);
      render();
      const updatedButtons = [...list.querySelectorAll("[data-toggle-player]")].filter(item => item.dataset.togglePlayer === file);
      updatedButtons[index]?.focus();
      setMessage(visible ? "Scheda visibile sul sito." : "Scheda nascosta sul sito.", "success");
    } catch (error) {
      setMessage(`Visibilità non aggiornata: ${error.message}`, "error");
    } finally {
      submitButton.disabled = false;
    }
  }

  function init() {
    characterTypeInput.addEventListener("change", () => {
      syncPlayerFields();
      syncSimpleCardFields();
    });
    syncPlayerFields();
    simpleCardToggle.addEventListener("change", syncSimpleCardFields);
    variantToggle.addEventListener("change", syncVariantFields);
    destination.addEventListener("change", () => {
      renderExtraMissions(selectedMissionIds().slice(1));
      syncSimpleCardFields();
    });
    importInput.addEventListener("change", importPlayer);
    syncSimpleCardFields();
    form.addEventListener("submit", save);
    cancelButton.addEventListener("click", resetEditor);
    list.addEventListener("click", event => {
      if (submitButton.disabled) return;
      const editButton = event.target.closest("[data-edit-player]");
      const removeButton = event.target.closest("[data-remove-player]");
      const moveButton = event.target.closest("[data-move-player]");
      const visibilityButton = event.target.closest("[data-toggle-player]");
      if (visibilityButton) toggleVisibility(visibilityButton);
      else if (editButton) edit(editButton.dataset.editPlayer);
      else if (removeButton) remove(removeButton.dataset.removePlayer);
      else if (moveButton?.hasAttribute("data-player-mission")) moveInMission(moveButton.dataset.movePlayer, moveButton.dataset.playerMission, Number(moveButton.dataset.delta));
      else if (moveButton) move(moveButton.dataset.movePlayer, moveButton.dataset.playerRank, Number(moveButton.dataset.delta));
    });
  }

  window.PlayerAdmin = { init, load, edit };
})();
