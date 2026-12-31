(() => {
  const { isVisible } = window.LetherelContent;
  const { escapeHtml, slugify } = window.LetherelShared;
  const visibilityButton = window.LetherelVisibilityButton;
  const form = document.getElementById("adventure-form");
  const list = document.getElementById("adventure-list");
  const count = document.getElementById("adventure-count");
  const message = document.getElementById("adventure-message");
  const formTitle = document.getElementById("adventure-form-title");
  const formKicker = document.getElementById("adventure-form-kicker");
  const submitButton = document.getElementById("adventure-submit");
  const cancelButton = document.getElementById("adventure-cancel");
  const participantsList = document.getElementById("adventure-participants-list");
  const addParticipantButton = document.getElementById("adventure-add-participant");
  const playersList = document.getElementById("adventure-players-list");
  const addPlayerButton = document.getElementById("adventure-add-player");
  const playerOptions = document.getElementById("adventure-player-options");
  const soundtrackList = document.getElementById("adventure-soundtrack-list");
  const addTrackButton = document.getElementById("adventure-add-track");
  let data = null;
  let editingIndex = null;
  let originalDraft = null;
  let togglingVisibility = false;
  let characters = [];

  function setMessage(text, kind = "") {
    message.textContent = text;
    message.dataset.kind = kind;
  }

  function characterOptions(selected = "") {
    const options = ['<option value="">Scegli una scheda</option>'];
    if (selected && !characters.some(card => card.file === selected)) {
      options.push(`<option value="${escapeHtml(selected)}" selected>Scheda non disponibile (${escapeHtml(selected)})</option>`);
    }
    for (const { file, name } of characters) {
      options.push(`<option value="${escapeHtml(file)}"${file === selected ? " selected" : ""}>${escapeHtml(name)}</option>`);
    }
    return options.join("");
  }

  function participantMarkup(participant = {}) {
    const group = participant.group === "NPC" ? "NPC" : "PC";
    const linked = Boolean(participant.characterRef);
    return `<div class="adventure-participant-row" data-adventure-participant>
      <label>Nome<input data-participant-name required maxlength="100" value="${escapeHtml(participant.name)}" placeholder="Nome del partecipante"></label>
      <label>Gruppo<select data-participant-group><option value="PC"${group === "PC" ? " selected" : ""}>PC</option><option value="NPC"${group === "NPC" ? " selected" : ""}>NPC</option></select></label>
      <label class="alive-toggle adventure-participant-inactive"><input data-participant-inactive type="checkbox"${participant.inactive === true ? " checked" : ""}><span><strong>Ritirato</strong></span></label>
      <button class="record-action danger" type="button" data-remove-participant aria-label="Rimuovi partecipante" title="Rimuovi">×</button>
      <label class="adventure-participant-presentation">Sul sito<select data-participant-presentation>
        <option value="text">Solo testo</option><option value="link"${linked ? " selected" : ""}>Collega a una scheda</option>
      </select></label>
      <label class="adventure-participant-reference"${linked ? "" : " hidden"}>Scheda del personaggio<select data-participant-reference ${linked ? "required" : "disabled"}>
        ${characterOptions(participant.characterRef)}
      </select></label>
    </div>`;
  }

  function renderParticipants(participants = []) {
    participantsList.innerHTML = participants.length
      ? participants.map(participantMarkup).join("")
      : '<p class="empty-state">Nessun partecipante inserito.</p>';
  }

  function collectParticipants() {
    return [...participantsList.querySelectorAll("[data-adventure-participant]")].map(row => {
      const characterRef = row.querySelector("[data-participant-reference]").value;
      const linked = row.querySelector("[data-participant-presentation]").value === "link";
      return {
        group: row.querySelector("[data-participant-group]").value,
        name: row.querySelector("[data-participant-name]").value.trim(),
        inactive: row.querySelector("[data-participant-inactive]").checked,
        ...(linked && characterRef ? { characterRef } : {})
      };
    });
  }

  function playerMarkup(name = "") {
    return `<div class="adventure-player-row">
      <input data-adventure-player list="adventure-player-options" required value="${escapeHtml(name)}" aria-label="Nome del giocatore" placeholder="Scegli un player o scrivi un nome">
      <button class="record-action danger" type="button" data-remove-player aria-label="Rimuovi giocatore" title="Rimuovi giocatore">×</button>
    </div>`;
  }

  function renderPlayers(players = []) {
    playersList.innerHTML = players.length ? players.map(playerMarkup).join("")
      : '<p class="empty-state">Nessun giocatore inserito.</p>';
  }

  function playerNames(values) {
    return Array.isArray(values) ? values.filter(name => typeof name === "string")
      .map(name => name.trim()).filter(Boolean) : [];
  }

  function collectPlayers() {
    return playerNames([...playersList.querySelectorAll("[data-adventure-player]")].map(input => input.value));
  }

  function trackMarkup(track = {}) {
    return `<div class="adventure-track-row admin-form-grid" data-adventure-track>
      <label>Nome del brano<input data-track-title required maxlength="160" value="${escapeHtml(track.titolo)}"></label>
      <button class="record-action danger" type="button" data-remove-track aria-label="Rimuovi brano" title="Rimuovi brano">×</button>
      <div class="form-span" data-project-file="audio"><label>File audio<input data-track-file readonly placeholder="Nessun audio selezionato" value="${escapeHtml(track.file)}"></label></div>
      <label class="form-span">Info del brano (i)<textarea data-track-info rows="2" placeholder="Autore, titolo originale o note">${escapeHtml(track.info)}</textarea></label>
    </div>`;
  }

  function renderSoundtrack(tracks = []) {
    soundtrackList.innerHTML = tracks.map(trackMarkup).join("");
    ProjectFileFields.decorate(soundtrackList);
  }

  function collectSoundtrack() {
    return [...soundtrackList.querySelectorAll("[data-adventure-track]")].map(row => {
      const info = row.querySelector("[data-track-info]").value.trim();
      return {
        titolo: row.querySelector("[data-track-title]").value.trim(),
        file: row.querySelector("[data-track-file]").value.trim(),
        ...(info ? { info } : {})
      };
    });
  }

  function renderList() {
    count.textContent = String(data.adventures.length);
    if (!data.adventures.length) {
      list.innerHTML = '<p class="empty-state">Nessuna avventura pubblicata.</p>';
      return;
    }
    list.innerHTML = data.adventures.map((adventure, index) => `<article class="record-row">
      <div class="record-copy"><strong>${escapeHtml(adventure.title || "Senza titolo")}</strong><small>${escapeHtml(adventure.subtitle || `${adventure.participants?.length || 0} partecipanti`)}</small></div>
      <div class="record-actions">
        ${visibilityButton(adventure, adventure.title, "data-toggle-adventure", index)}
        <button type="button" class="record-action" data-edit-adventure="${index}" aria-label="Modifica ${escapeHtml(adventure.title)}" title="Modifica">✎</button>
        <button type="button" class="record-action" data-move-adventure="${index}" data-delta="-1" aria-label="Sposta ${escapeHtml(adventure.title)} in alto" title="Sposta su" ${index === 0 ? "disabled" : ""}>↑</button>
        <button type="button" class="record-action" data-move-adventure="${index}" data-delta="1" aria-label="Sposta ${escapeHtml(adventure.title)} in basso" title="Sposta giù" ${index === data.adventures.length - 1 ? "disabled" : ""}>↓</button>
        <button type="button" class="record-action danger" data-remove-adventure="${index}" aria-label="Rimuovi ${escapeHtml(adventure.title)}" title="Rimuovi">×</button>
      </div>
    </article>`).join("");
  }

  async function load() {
    const edited = data?.adventures[editingIndex];
    const catalog = LocalRepository.catalog;
    const [stored, cards, profiles] = await Promise.all([
      catalog.read("adventures"), catalog.characters(),
      catalog.read("playerProfiles").catch(error => {
        if (error.name === "NotFoundError") return { players: [] };
        throw error;
      })
    ]);
    characters = cards.entries.filter(entry => entry.data?.nome)
      .map(({ file, data }) => ({ file, name: String(data.nome).trim() }))
      .filter(card => card.name).sort((left, right) => left.name.localeCompare(right.name, "it"));
    for (const select of participantsList.querySelectorAll("[data-participant-reference]")) {
      select.innerHTML = characterOptions(select.value);
    }
    const names = profiles.players.filter(profile => typeof profile?.name === "string")
      .map(profile => profile.name.trim()).filter(Boolean);
    playerOptions.replaceChildren(...[...new Set(names)].sort((a, b) => a.localeCompare(b, "it"))
      .map(name => new Option(name, name)));
    data = { district: "Distretto Rovere", title: "Avventure", ...stored };
    if (edited) {
      const index = findAdventure(data.adventures, edited);
      if (index < 0) resetEditor();
      else editingIndex = index;
    }
    renderList();
  }

  function resetEditor() {
    editingIndex = null;
    originalDraft = null;
    form.reset();
    renderParticipants();
    renderPlayers();
    renderSoundtrack();
    formTitle.textContent = "Aggiungi avventura";
    formKicker.textContent = "Nuova avventura";
    submitButton.textContent = "Aggiungi avventura";
    cancelButton.hidden = true;
  }

  function edit(index) {
    const adventure = data.adventures[index];
    if (!adventure) return;
    editingIndex = index;
    form.elements.namedItem("title").value = adventure.title || "";
    form.elements.namedItem("subtitle").value = adventure.subtitle || "";
    form.elements.namedItem("showInMissionCharacters").checked = adventure.showInMissionCharacters !== false;
    form.elements.namedItem("image").value = adventure.artwork?.src || "";
    form.elements.namedItem("image-alt").value = adventure.artwork?.alt || "";
    form.elements.namedItem("contractor").value = adventure.contractor || "";
    form.elements.namedItem("reward").value = adventure.reward || "";
    form.elements.namedItem("sessions").value = adventure.sessions ?? "";
    form.elements.namedItem("notes").value = adventure.notes || "";
    renderPlayers(playerNames(adventure.players));
    renderParticipants(Array.isArray(adventure.participants) ? adventure.participants : []);
    renderSoundtrack(Array.isArray(adventure.soundtrack) ? adventure.soundtrack : []);
    originalDraft = createAdventure(new FormData(form), adventure);
    formTitle.textContent = `Modifica ${adventure.title || "avventura"}`;
    formKicker.textContent = "Avventura esistente";
    submitButton.textContent = "Salva modifiche";
    cancelButton.hidden = false;
    setMessage("Modifica i campi e salva per aggiornare questa avventura.");
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function createAdventure(values, existing = null, entries = data.adventures) {
    const title = String(values.get("title") || "").trim();
    const baseId = slugify(title);
    if (!title || !baseId) throw new Error("Inserisci un titolo valido.");
    let id = existing?.id;
    if (!id) {
      const usedIds = new Set(entries.map(adventure => adventure.id));
      id = baseId;
      let suffix = 2;
      while (usedIds.has(id)) id = `${baseId}-${suffix++}`;
    }
    const image = String(values.get("image") || "").trim();
    const soundtrack = collectSoundtrack();
    return {
      ...(existing || {}),
      id,
      title,
      showInMissionCharacters: values.has("showInMissionCharacters"),
      subtitle: String(values.get("subtitle") || "").trim(),
      artwork: { ...(existing?.artwork || {}), src: image, alt: String(values.get("image-alt") || "").trim() },
      participants: collectParticipants(),
      ...(soundtrack.length || Array.isArray(existing?.soundtrack) ? { soundtrack } : {}),
      contractor: String(values.get("contractor") || "").trim(),
      reward: String(values.get("reward") || "").trim(),
      sessions: String(values.get("sessions") || "").trim(),
      notes: String(values.get("notes") || "").trim(),
      players: collectPlayers()
    };
  }

  function findAdventure(entries, adventure) {
    return entries.findIndex(entry => adventure.id ? entry.id === adventure.id : !entry.id && entry.title === adventure.title);
  }

  async function changeAdventures(index, change) {
    if (togglingVisibility) return false;
    togglingVisibility = true;
    const target = data.adventures[index];
    const edited = data.adventures[editingIndex];
    try {
      data = await LocalRepository.updateAdventures(entries => {
        const position = target ? findAdventure(entries, target) : -1;
        if (index != null && position < 0) throw new Error("Avventura non più disponibile.");
        return change([...entries], position);
      });
      if (edited) {
        const position = findAdventure(data.adventures, edited);
        if (position < 0) resetEditor();
        else editingIndex = position;
      }
      renderList();
      return true;
    } catch (error) {
      setMessage(`Aggiornamento non riuscito: ${error.message}`, "error");
      return false;
    } finally {
      togglingVisibility = false;
    }
  }

  async function save(event) {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const values = new FormData(form);
    let draft;
    try {
      draft = createAdventure(values, data.adventures[editingIndex]);
      if (draft.soundtrack?.some(track => !track.titolo || !track.file)) {
        throw new Error("Per ogni brano OST inserisci il nome e scegli un file audio.");
      }
    } catch (error) {
      setMessage(error.message, "error");
      return;
    }
    const baseline = originalDraft;
    const signature = rows => JSON.stringify((rows || []).map(row =>
      [row.group, row.name, Boolean(row.inactive), row.characterRef || ""]));
    const saved = await changeAdventures(editingIndex, (entries, index) => {
      if (index >= 0) {
        const latest = entries[index];
        const editedParticipants = signature(draft.participants) !== signature(baseline.participants);
        if (editedParticipants && signature(latest.participants) !== signature(baseline.participants)) {
          throw new Error("I partecipanti sono cambiati. Riapri l’avventura per modificarli.");
        }
        const updated = { ...latest, id: latest.id || draft.id };
        for (const key of ["title", "showInMissionCharacters", "subtitle", "contractor", "reward", "sessions", "notes"]) {
          if (JSON.stringify(draft[key]) !== JSON.stringify(baseline[key])) updated[key] = draft[key];
        }
        if (JSON.stringify(draft.players) !== JSON.stringify(baseline.players)) {
          if (JSON.stringify(playerNames(latest.players)) !== JSON.stringify(baseline.players)) {
            throw new Error("I giocatori sono cambiati. Riapri l’avventura per modificarli.");
          }
          updated.players = draft.players;
        }
        for (const key of ["src", "alt"]) {
          if (draft.artwork[key] !== baseline.artwork[key]) updated.artwork = { ...updated.artwork, [key]: draft.artwork[key] };
        }
        if (editedParticipants) updated.participants = draft.participants;
        if (JSON.stringify(draft.soundtrack) !== JSON.stringify(baseline.soundtrack)) {
          if (JSON.stringify(latest.soundtrack) !== JSON.stringify(baseline.soundtrack)) {
            throw new Error("I brani OST sono cambiati. Riapri l’avventura per modificarli.");
          }
          updated.soundtrack = draft.soundtrack;
        }
        entries[index] = updated;
      } else {
        let order = entries.reduce((max, entry) => Math.max(max, entry.createdOrder ?? 0), 0);
        entries = entries.map(entry => entry.createdOrder == null ? { ...entry, createdOrder: ++order } : entry);
        const { id } = createAdventure(values, null, entries);
        entries.push({ ...draft, id, createdOrder: order + 1 });
      }
      return entries;
    });
    if (saved) {
      resetEditor();
      setMessage("Avventura salvata.", "success");
    }
  }

  async function toggleVisibility(index) {
    let visible, position;
    const saved = await changeAdventures(index, (entries, target) => {
      position = target;
      visible = !isVisible(entries[target]);
      entries[target] = { ...entries[target], visible };
      return entries;
    });
    if (saved) {
      list.querySelector(`[data-toggle-adventure="${position}"]`)?.focus();
      setMessage(visible ? "Avventura visibile sul sito." : "Avventura nascosta sul sito.", "success");
    }
  }

  async function remove(index) {
    const adventure = data.adventures[index];
    if (!adventure || !window.confirm(`Rimuovere "${adventure.title}" dalle Avventure?`)) return;
    if (await changeAdventures(index, async (entries, target) => {
      const { id } = entries[target];
      if (id) {
        const [cards, places, calendar] = await Promise.all([
          LocalRepository.catalog.characters(), LocalRepository.catalog.read("places"),
          LocalRepository.catalog.read("calendar")
        ]);
        const unreadable = cards.entries.find(entry => entry.error);
        if (unreadable) throw unreadable.error;
        const usedBy = [
          ...cards.entries.filter(({ data }) => Array.isArray(data.missionIds) && data.missionIds.includes(id)).map(({ data }) => data.nome),
          ...places.places.filter(place => Array.isArray(place.adventureIds) && place.adventureIds.includes(id)).map(place => place.name),
          ...calendar.timeline.flatMap((entry, position) => ["sessionGroups", "sessionDates"].some(field =>
            Array.isArray(entry[field]) && entry[field].some(session => session?.adventureId === id)) ? [`Calendario, voce ${position + 1}`] : [])
        ];
        if (usedBy.length) {
          throw new Error(`Avventura collegata a ${usedBy.join(", ")}. Puoi nasconderla o rimuovere i collegamenti prima di eliminarla.`);
        }
      }
      return entries.filter((_, position) => position !== target);
    })) {
      setMessage("Avventura rimossa.", "success");
    }
  }

  async function move(index, delta) {
    await changeAdventures(index, (entries, source) => {
      const target = source + delta;
      if (target < 0 || target >= entries.length) return null;
      [entries[source], entries[target]] = [entries[target], entries[source]];
      return entries;
    });
  }

  function init() {
    form.addEventListener("submit", save);
    cancelButton.addEventListener("click", resetEditor);
    addPlayerButton.addEventListener("click", () => {
      playersList.querySelector(".empty-state")?.remove();
      playersList.insertAdjacentHTML("beforeend", playerMarkup());
      playersList.lastElementChild.querySelector("[data-adventure-player]").focus();
    });
    playersList.addEventListener("click", event => {
      const removeButton = event.target.closest("[data-remove-player]");
      if (!removeButton) return;
      removeButton.closest(".adventure-player-row").remove();
      if (!playersList.childElementCount) renderPlayers();
      addPlayerButton.focus();
    });
    addTrackButton.addEventListener("click", () => {
      soundtrackList.insertAdjacentHTML("beforeend", trackMarkup());
      ProjectFileFields.decorate(soundtrackList);
      soundtrackList.lastElementChild.querySelector("[data-track-title]").focus();
    });
    soundtrackList.addEventListener("click", event => {
      const removeButton = event.target.closest("[data-remove-track]");
      if (!removeButton) return;
      removeButton.closest("[data-adventure-track]").remove();
      addTrackButton.focus();
    });
    addParticipantButton.addEventListener("click", () => {
      participantsList.querySelector(".empty-state")?.remove();
      participantsList.insertAdjacentHTML("beforeend", participantMarkup());
      participantsList.lastElementChild?.querySelector("[data-participant-name]")?.focus();
    });
    participantsList.addEventListener("click", event => {
      const removeButton = event.target.closest("[data-remove-participant]");
      if (!removeButton) return;
      const row = removeButton.closest("[data-adventure-participant]");
      row?.remove();
      if (!participantsList.childElementCount) renderParticipants();
    });
    participantsList.addEventListener("change", event => {
      const row = event.target.closest("[data-adventure-participant]");
      if (!row) return;
      const reference = row.querySelector("[data-participant-reference]");
      if (event.target.matches("[data-participant-presentation]")) {
        const linked = event.target.value === "link";
        reference.closest("label").hidden = !linked;
        reference.disabled = !linked;
        reference.required = linked;
      } else if (event.target === reference) {
        const name = row.querySelector("[data-participant-name]");
        if (!name.value.trim()) name.value = characters.find(card => card.file === reference.value)?.name || "";
      }
    });
    list.addEventListener("click", event => {
      if (togglingVisibility) return;
      const visibilityButton = event.target.closest("[data-toggle-adventure]");
      const editButton = event.target.closest("[data-edit-adventure]");
      const removeButton = event.target.closest("[data-remove-adventure]");
      const moveButton = event.target.closest("[data-move-adventure]");
      if (visibilityButton) toggleVisibility(Number(visibilityButton.dataset.toggleAdventure));
      else if (editButton) edit(Number(editButton.dataset.editAdventure));
      else if (removeButton) remove(Number(removeButton.dataset.removeAdventure));
      else if (moveButton) move(Number(moveButton.dataset.moveAdventure), Number(moveButton.dataset.delta));
    });
    renderParticipants();
    renderPlayers();
  }

  window.AdventuresAdmin = { init, load };
})();
