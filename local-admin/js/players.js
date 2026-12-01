(() => {
  const manifestPath = "assets/data/player-cards/index.json";
  const rosterPath = "assets/data/player-cards/roster.json";
  const adventuresPath = "assets/data/avventure.json";
  const placesPath = "assets/data/luoghi.json";
  const { collect, assignmentIds, sortCharacters } = window.LetherelCharacterMissions;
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
  const destination = form.elements.namedItem("destinazione");
  const rankInput = form.elements.namedItem("rango");
  const rankField = document.getElementById("player-rank-field");
  const extraMissions = document.getElementById("player-other-missions");
  const missionCheckboxes = extraMissions.querySelector("div");
  const importInput = document.getElementById("player-import");
  const fullCardFields = [...form.querySelectorAll("[data-full-card-field]")];
  let manifest = [];
  let roster = {};
  let players = [];
  let editingFile = null;
  let adventures;
  let missions = [];

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]));
  }

  function normalize(value) {
    return String(value ?? "").toLocaleLowerCase("it").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  }

  function slugify(value) {
    return normalize(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  function lines(value) {
    return String(value ?? "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  }

  function setMessage(text, kind = "") {
    message.textContent = text;
    message.dataset.kind = kind;
  }

  function syncSimpleCardFields() {
    const assignedToMission = Boolean(destination.value);
    const simple = assignedToMission || simpleCardToggle.checked;
    simpleCardToggle.closest("label").hidden = assignedToMission;
    rankField.hidden = assignedToMission;
    rankInput.disabled = assignedToMission;
    fullCardFields.forEach(field => {
      field.hidden = simple;
      field.querySelectorAll("input, select, textarea, button").forEach(control => { control.disabled = simple; });
    });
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

  async function updateAdventureCharacterReferences(previous, next, oldFile, newFile) {
    if (!previous) return;
    const previousIds = assignmentIds(previous);
    const nextIds = assignmentIds(next);
    const affected = previousIds.filter(id => previous.nome !== next?.nome || !nextIds.includes(id));
    const fileChanged = oldFile !== newFile;
    if (!affected.length && !fileChanged) return;

    const current = await LocalRepository.readJson(adventuresPath);
    let changed = false;
    const entries = current.adventures.map(adventure => {
      const updates = {};
      if (affected.includes(adventure.id) && Array.isArray(adventure.npcOrder) && adventure.npcOrder.includes(previous.nome)) {
        updates.npcOrder = nextIds.includes(adventure.id)
          ? adventure.npcOrder.map(name => name === previous.nome ? next.nome : name)
          : adventure.npcOrder.filter(name => name !== previous.nome);
      }
      if (fileChanged && Array.isArray(adventure.participants) && adventure.participants.some(person => person?.characterRef === oldFile)) {
        updates.participants = adventure.participants.map(person => {
          if (person?.characterRef !== oldFile) return person;
          if (newFile) return { ...person, characterRef: newFile };
          const { characterRef, ...participant } = person;
          return participant;
        });
      }
      if (!Object.keys(updates).length) return adventure;
      changed = true;
      return { ...adventure, ...updates };
    });
    if (changed) await LocalRepository.writeJson(adventuresPath, { ...current, adventures: entries });
  }

  async function updateCharacterReferences(previous, next, oldFile, newFile) {
    let originalPlaces;
    if (previous && oldFile !== newFile && await LocalRepository.exists(placesPath)) {
      const current = await LocalRepository.readJson(placesPath);
      let changed = false;
      const places = current.places.map(place => {
        if (!Array.isArray(place.characters) || !place.characters.includes(oldFile)) return place;
        changed = true;
        const characters = newFile
          ? [...new Set(place.characters.map(file => file === oldFile ? newFile : file))]
          : place.characters.filter(file => file !== oldFile);
        return { ...place, characters };
      });
      if (changed) {
        await LocalRepository.writeJson(placesPath, { ...current, places });
        originalPlaces = current;
      }
    }
    try {
      await updateAdventureCharacterReferences(previous, next, oldFile, newFile);
    } catch (error) {
      if (originalPlaces) await LocalRepository.writeJson(placesPath, originalPlaces);
      throw error;
    }
  }

  async function load() {
    const selected = destination.selectedIndex < 0 ? null : selectedMissionIds();
    [manifest, roster, adventures] = await Promise.all([
      LocalRepository.readJson(manifestPath),
      LocalRepository.readJson(rosterPath),
      LocalRepository.readJson(adventuresPath)
    ]);
    if (!Array.isArray(manifest) || !roster || typeof roster !== "object") {
      throw new Error("Manifest o roster non hanno il formato previsto.");
    }
    players = await Promise.all(manifest.map(async file => ({
      file,
      data: await LocalRepository.readJson(`assets/data/player-cards/${file}`)
    })));
    renderDestinations(selected);
    render();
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
        return `<article class="record-row">
          <div class="record-copy"><strong>${escapeHtml(player.data.nome || player.file)}</strong><small>${escapeHtml(rankLabel(rank))} · ${escapeHtml(player.file)}</small></div>
          <div class="record-actions"><button type="button" class="record-action" data-move-player="${escapeHtml(player.file)}" data-player-rank="${escapeHtml(rank)}" data-delta="-1" aria-label="Sposta ${escapeHtml(name)} su" title="Sposta su" ${index === 0 ? "disabled" : ""}>↑</button><button type="button" class="record-action" data-move-player="${escapeHtml(player.file)}" data-player-rank="${escapeHtml(rank)}" data-delta="1" aria-label="Sposta ${escapeHtml(name)} giù" title="Sposta giù" ${index === names.length - 1 ? "disabled" : ""}>↓</button><button type="button" class="record-action" data-edit-player="${escapeHtml(player.file)}" aria-label="Modifica ${escapeHtml(name)}" title="Modifica">✎</button><button type="button" class="record-action danger" data-remove-player="${escapeHtml(player.file)}" aria-label="Rimuovi ${escapeHtml(name)}" title="Rimuovi">×</button></div>
        </article>`;
      }).join("");
      if (!rows) return "";
      const heading = rank === "3" ? "Coordinatore · Rango 3" : rankLabel(rank);
      return `<section class="record-section"><h4>${escapeHtml(heading)}</h4><div class="record-section-list">${rows}</div></section>`;
    }).join("");
    const renderRecord = ({ file, data }, placement, moveControls = "") => `<article class="record-row">
      <div class="record-copy"><strong>${escapeHtml(data.nome || file)}</strong><small>${escapeHtml(placement)} · ${escapeHtml(file)}</small></div>
      <div class="record-actions">${moveControls}<button type="button" class="record-action" data-edit-player="${escapeHtml(file)}" aria-label="Modifica ${escapeHtml(data.nome || file)}" title="Modifica">✎</button><button type="button" class="record-action danger" data-remove-player="${escapeHtml(file)}" aria-label="Rimuovi ${escapeHtml(data.nome || file)}" title="Rimuovi">×</button></div>
    </article>`;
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
    form.reset();
    renderDestinations();
    formTitle.textContent = "Aggiungi personaggio";
    formKicker.textContent = "Nuova scheda";
    submitButton.textContent = "Crea scheda";
    cancelButton.hidden = true;
  }

  function populateFields(player) {
    form.elements.namedItem("nome").value = player.nome || "";
    subtitleInput.value = player.sottotitolo || "";
    form.elements.namedItem("rango").value = rankOf(player.nome) === "?" ? "1" : rankOf(player.nome);
    form.elements.namedItem("classe").value = player.classe || "";
    form.elements.namedItem("razza").value = player.razza || "";
    form.elements.namedItem("background").value = player.background || "";
    form.elements.namedItem("descrizione").value = (Array.isArray(player.descrizione) ? player.descrizione : [player.descrizione || ""]).join("\n");
    form.elements.namedItem("immagine").value = player.immagine || "";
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
    const sottotitolo = fieldValue("sottotitolo");
    if ((simpleCard || missionIds.length) && !immagine) throw new Error("Scegli un'immagine per la scheda.");
    if (simpleCard || missionIds.length) {
      const card = missionIds.length
        ? { ...(previous || { simpleCard: true }), nome, immagine, missionIds }
        : { nome, simpleCard: true, immagine };
      if (sottotitolo) card.sottotitolo = sottotitolo;
      else delete card.sottotitolo;
      return card;
    }
    const songTitle = fieldValue("song-titolo");
    const songFile = fieldValue("song-file");
    if (Boolean(songTitle) !== Boolean(songFile)) {
      throw new Error("Per la Mood Song inserisci il titolo e scegli un file audio.");
    }
    return {
      nome,
      ...(sottotitolo ? { sottotitolo } : {}),
      ALive: form.elements.namedItem("ALive").checked,
      simpleCard: false,
      classe: fieldValue("classe"),
      razza: fieldValue("razza"),
      background: fieldValue("background"),
      descrizione: lines(fieldValue("descrizione")),
      immagine,
      imprese: lines(fieldValue("imprese")),
      song: songTitle && songFile ? { titolo: songTitle, file: songFile } : null
    };
  }

  function rosterAfterChange(previousName, nextName, nextRank) {
    const oldRank = rankOf(previousName);
    const oldIndex = Array.isArray(roster[oldRank])
      ? roster[oldRank].findIndex(name => normalize(name) === normalize(previousName))
      : -1;
    const nextRoster = Object.fromEntries(Object.entries(roster).map(([rank, names]) => [
      rank,
      Array.isArray(names) ? names.filter(name => normalize(name) !== normalize(previousName)) : []
    ]));
    if (nextRank === null) return nextRoster;
    if (!Array.isArray(nextRoster[nextRank])) nextRoster[nextRank] = [];
    if (oldRank === nextRank && oldIndex >= 0) nextRoster[nextRank].splice(Math.min(oldIndex, nextRoster[nextRank].length), 0, nextName);
    else nextRoster[nextRank].push(nextName);
    return nextRoster;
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
      const slug = slugify(name);
      if (!name || !slug) throw new Error("Inserisci un nome valido.");
      if (players.some(item => item.file !== editingFile && normalize(item.data.nome) === normalize(name))) {
        throw new Error("Esiste già un personaggio con questo nome.");
      }
      const file = `${slug}.json`;
      const renamed = Boolean(previous && file !== editingFile);
      if ((renamed || !previous) && (manifest.includes(file) || await LocalRepository.exists(`assets/data/player-cards/${file}`))) {
        throw new Error(`Esiste già il file ${file}. Scegli un nome diverso o rinomina il file esistente.`);
      }

      const nextManifest = previous
        ? manifest.map(item => item === editingFile ? file : item)
        : [...manifest, file];
      const nextRoster = previous
        ? rosterAfterChange(previous.data.nome, name, rank)
        : rank === null ? roster : { ...roster, [rank]: [...(Array.isArray(roster[rank]) ? roster[rank] : []), name] };
      const previousFile = editingFile;
      try {
        await LocalRepository.writeJson(`assets/data/player-cards/${file}`, player, { create: !previous || renamed });
        await LocalRepository.writeJson(manifestPath, nextManifest);
        if (nextRoster !== roster) await LocalRepository.writeJson(rosterPath, nextRoster);
        if (renamed) await LocalRepository.removeFile(`assets/data/player-cards/${previousFile}`);
        await updateCharacterReferences(previous?.data, player, previousFile, file);
      } catch (error) {
        const rollback = [LocalRepository.writeJson(manifestPath, manifest)];
        if (nextRoster !== roster) rollback.push(LocalRepository.writeJson(rosterPath, roster));
        if (previous) rollback.push(LocalRepository.writeJson(`assets/data/player-cards/${previousFile}`, previous.data, { create: true }));
        if (!previous || renamed) rollback.push(LocalRepository.removeFile(`assets/data/player-cards/${file}`));
        await Promise.allSettled(rollback);
        throw error;
      }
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

    const nextManifest = manifest.filter(item => item !== file);
    const nextRoster = Object.fromEntries(Object.entries(roster).map(([rank, names]) => [
      rank,
      Array.isArray(names) ? names.filter(name => normalize(name) !== normalize(player.data.nome)) : []
    ]));
    try {
      await LocalRepository.removeFile(`assets/data/player-cards/${file}`);
      try {
        await LocalRepository.writeJson(manifestPath, nextManifest);
        await LocalRepository.writeJson(rosterPath, nextRoster);
        await updateCharacterReferences(player.data, null, file, null);
      } catch (error) {
        await Promise.allSettled([
          LocalRepository.writeJson(`assets/data/player-cards/${file}`, player.data, { create: true }),
          LocalRepository.writeJson(manifestPath, manifest),
          LocalRepository.writeJson(rosterPath, roster)
        ]);
        throw error;
      }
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
    const names = Array.isArray(roster[rank]) ? [...roster[rank]] : null;
    if (!player || !names) return;
    const index = names.findIndex(name => normalize(name) === normalize(player.data.nome));
    const target = index + delta;
    if (index < 0 || target < 0 || target >= names.length) return;
    [names[index], names[target]] = [names[target], names[index]];
    const nextRoster = { ...roster, [rank]: names };
    try {
      await LocalRepository.writeJson(rosterPath, nextRoster);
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
      const current = await LocalRepository.readJson(adventuresPath);
      const mission = collect(current).find(item => item.id === id);
      if (!mission) throw new Error("L'avventura non è più nel registro.");
      const names = orderedMissionCards(id, mission.npcOrder).map(card => card.nome);
      const index = names.indexOf(player.data.nome);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= names.length) return;
      [names[index], names[target]] = [names[target], names[index]];
      const entries = current.adventures.map(adventure => adventure.id === id ? { ...adventure, npcOrder: names } : adventure);
      const updated = { ...current, adventures: entries };
      await LocalRepository.writeJson(adventuresPath, updated);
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

  function init() {
    simpleCardToggle.addEventListener("change", syncSimpleCardFields);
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
      if (editButton) edit(editButton.dataset.editPlayer);
      else if (removeButton) remove(removeButton.dataset.removePlayer);
      else if (moveButton?.hasAttribute("data-player-mission")) moveInMission(moveButton.dataset.movePlayer, moveButton.dataset.playerMission, Number(moveButton.dataset.delta));
      else if (moveButton) move(moveButton.dataset.movePlayer, moveButton.dataset.playerRank, Number(moveButton.dataset.delta));
    });
  }

  window.PlayerAdmin = { init, load };
})();
