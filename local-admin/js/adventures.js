(() => {
  const ADVENTURES_PATH = "assets/data/avventure.json";
  const CHARACTER_DIRECTORY = "assets/data/player-cards/";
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
  let data = null;
  let editingIndex = null;
  let characters = [];

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]));
  }

  function slugify(value) {
    return String(value ?? "").toLocaleLowerCase("it").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  function lines(value) {
    return String(value ?? "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  }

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

  function renderList() {
    count.textContent = String(data.adventures.length);
    if (!data.adventures.length) {
      list.innerHTML = '<p class="empty-state">Nessuna avventura pubblicata.</p>';
      return;
    }
    list.innerHTML = data.adventures.map((adventure, index) => `<article class="record-row">
      <div class="record-copy"><strong>${escapeHtml(adventure.title || "Senza titolo")}</strong><small>${escapeHtml(adventure.subtitle || `${adventure.participants?.length || 0} partecipanti`)}</small></div>
      <div class="record-actions">
        <button type="button" class="record-action" data-edit-adventure="${index}" aria-label="Modifica ${escapeHtml(adventure.title)}" title="Modifica">✎</button>
        <button type="button" class="record-action" data-move-adventure="${index}" data-delta="-1" aria-label="Sposta ${escapeHtml(adventure.title)} in alto" title="Sposta su" ${index === 0 ? "disabled" : ""}>↑</button>
        <button type="button" class="record-action" data-move-adventure="${index}" data-delta="1" aria-label="Sposta ${escapeHtml(adventure.title)} in basso" title="Sposta giù" ${index === data.adventures.length - 1 ? "disabled" : ""}>↓</button>
        <button type="button" class="record-action danger" data-remove-adventure="${index}" aria-label="Rimuovi ${escapeHtml(adventure.title)}" title="Rimuovi">×</button>
      </div>
    </article>`).join("");
  }

  async function load() {
    const [stored, manifest] = await Promise.all([
      LocalRepository.readJson(ADVENTURES_PATH),
      LocalRepository.readJson(CHARACTER_DIRECTORY + "index.json")
    ]);
    if (!stored || !Array.isArray(stored.adventures)) throw new Error("Il JSON delle Avventure deve contenere l’elenco adventures.");
    const cards = await Promise.allSettled(manifest.map(async file => {
      const card = await LocalRepository.readJson(CHARACTER_DIRECTORY + file);
      return { file, name: String(card.nome || "").trim() };
    }));
    characters = cards.filter(result => result.status === "fulfilled" && result.value.name)
      .map(result => result.value).sort((left, right) => left.name.localeCompare(right.name, "it"));
    for (const select of participantsList.querySelectorAll("[data-participant-reference]")) {
      select.innerHTML = characterOptions(select.value);
    }
    data = { district: "Distretto Rovere", title: "Avventure", ...stored };
    renderList();
  }

  function resetEditor() {
    editingIndex = null;
    form.reset();
    renderParticipants();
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
    form.elements.namedItem("players").value = (adventure.players || []).join("\n");
    renderParticipants(Array.isArray(adventure.participants) ? adventure.participants : []);
    formTitle.textContent = `Modifica ${adventure.title || "avventura"}`;
    formKicker.textContent = "Avventura esistente";
    submitButton.textContent = "Salva modifiche";
    cancelButton.hidden = false;
    setMessage("Modifica i campi e salva per aggiornare questa avventura.");
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function createAdventure(values, existing = null) {
    const title = String(values.get("title") || "").trim();
    const baseId = slugify(title);
    if (!title || !baseId) throw new Error("Inserisci un titolo valido.");
    let id = existing?.id;
    if (!id) {
      const usedIds = new Set(data.adventures.map(adventure => adventure.id));
      id = baseId;
      let suffix = 2;
      while (usedIds.has(id)) id = `${baseId}-${suffix++}`;
    }
    const image = String(values.get("image") || "").trim();
    return {
      ...(existing || {}),
      id,
      title,
      showInMissionCharacters: values.has("showInMissionCharacters"),
      subtitle: String(values.get("subtitle") || "").trim(),
      artwork: { ...(existing?.artwork || {}), src: image, alt: String(values.get("image-alt") || "").trim() },
      participants: collectParticipants(),
      contractor: String(values.get("contractor") || "").trim(),
      reward: String(values.get("reward") || "").trim(),
      sessions: String(values.get("sessions") || "").trim(),
      notes: String(values.get("notes") || "").trim(),
      players: lines(values.get("players"))
    };
  }

  async function save(event) {
    event.preventDefault();
    setMessage("");
    if (!form.reportValidity()) return;
    try {
      const previous = editingIndex == null ? null : data.adventures[editingIndex];
      if (editingIndex != null && !previous) throw new Error("L’avventura da modificare non è più nell’elenco. Ricarica i dati.");
      const adventure = createAdventure(new FormData(form), previous);
      const adventures = [...data.adventures];
      if (editingIndex == null) {
        let lastCreatedOrder = adventures.reduce((max, entry) => Math.max(max, entry.createdOrder ?? 0), 0);
        for (const [index, entry] of adventures.entries()) {
          if (entry.createdOrder == null) adventures[index] = { ...entry, createdOrder: ++lastCreatedOrder };
        }
        adventures.push({ ...adventure, createdOrder: lastCreatedOrder + 1 });
      } else {
        adventures[editingIndex] = adventure;
      }
      await LocalRepository.writeJson(ADVENTURES_PATH, { ...data, adventures });
      resetEditor();
      setMessage(previous ? `Avventura “${adventure.title}” aggiornata.` : `Avventura “${adventure.title}” aggiunta.`, "success");
      await load();
    } catch (error) {
      setMessage(`Salvataggio non riuscito: ${error.message}`, "error");
    }
  }

  async function remove(index) {
    const adventure = data.adventures[index];
    if (!adventure || !window.confirm(`Rimuovere “${adventure.title}” dalle Avventure?`)) return;
    try {
      await LocalRepository.writeJson(ADVENTURES_PATH, { ...data, adventures: data.adventures.filter((_, itemIndex) => itemIndex !== index) });
      if (editingIndex === index) resetEditor();
      else if (editingIndex != null && editingIndex > index) editingIndex -= 1;
      setMessage(`Avventura “${adventure.title}” rimossa.`, "success");
      await load();
    } catch (error) {
      setMessage(`Rimozione non riuscita: ${error.message}`, "error");
    }
  }

  async function move(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= data.adventures.length) return;
    const adventures = [...data.adventures];
    [adventures[index], adventures[target]] = [adventures[target], adventures[index]];
    try {
      await LocalRepository.writeJson(ADVENTURES_PATH, { ...data, adventures });
      if (editingIndex === index) editingIndex = target;
      else if (editingIndex === target) editingIndex = index;
      await load();
    } catch (error) {
      setMessage(`Riordino non riuscito: ${error.message}`, "error");
    }
  }

  function init() {
    form.addEventListener("submit", save);
    cancelButton.addEventListener("click", resetEditor);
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
      const editButton = event.target.closest("[data-edit-adventure]");
      const removeButton = event.target.closest("[data-remove-adventure]");
      const moveButton = event.target.closest("[data-move-adventure]");
      if (editButton) edit(Number(editButton.dataset.editAdventure));
      else if (removeButton) remove(Number(removeButton.dataset.removeAdventure));
      else if (moveButton) move(Number(moveButton.dataset.moveAdventure), Number(moveButton.dataset.delta));
    });
    renderParticipants();
  }

  window.AdventuresAdmin = { init, load };
})();
