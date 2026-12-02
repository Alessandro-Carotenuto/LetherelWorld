(() => {
  const CALENDAR_PATH = "assets/data/calendario.json";
  const editor = LocalRepository.createEditor(CALENDAR_PATH);
  const { readGroups } = window.LetherelCalendarSessions;
  const form = document.getElementById("calendar-form");
  const currentLabelInput = document.getElementById("calendar-current-label");
  const list = document.getElementById("calendar-timeline-list");
  const message = document.getElementById("calendar-message");
  const addEventButton = document.getElementById("calendar-add-event");
  const addLinkButton = document.getElementById("calendar-add-link");
  let calendar = { currentLabel: "Tempo attuale", timeline: [] };
  let adventures = [];

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]));
  }

  function setMessage(text, kind = "") {
    message.textContent = text;
    message.dataset.kind = kind;
  }

  function adventureOptions(selectedId) {
    const options = ['<option value="">Nessuna</option>'];
    for (const { id, title } of adventures) {
      options.push(`<option value="${escapeHtml(id)}"${id === selectedId ? " selected" : ""}>${escapeHtml(title)}</option>`);
    }
    if (selectedId && !adventures.some(adventure => adventure.id === selectedId)) {
      options.push(`<option value="${escapeHtml(selectedId)}" selected>Avventura non disponibile</option>`);
    }
    return options.join("");
  }

  function groupMarkup({ adventureId, dates }, groupIndex) {
    const fields = dates.map((date, dateIndex) => `
      <div class="calendar-date-editor">
        <label>Data reale<input type="date" data-calendar-session-date min="0001-01-01" max="9999-12-31" required value="${escapeHtml(date)}"></label>
        <button class="record-action danger" type="button" data-calendar-remove-date="${dateIndex}" aria-label="Rimuovi data reale">×</button>
      </div>`).join("");
    return `<fieldset class="admin-fieldset calendar-session-group" data-calendar-session-group="${groupIndex}">
      <legend>Gruppo di sessioni</legend>
      <label class="calendar-group-adventure">Avventura<select data-calendar-session-adventure>${adventureOptions(adventureId)}</select></label>
      <div class="calendar-date-list">${fields}</div>
      <div class="calendar-group-actions">
        <button class="admin-button secondary" type="button" data-calendar-add-date>Aggiungi data reale</button>
        <button class="admin-button secondary" type="button" data-calendar-remove-group>Rimuovi gruppo</button>
      </div>
    </fieldset>`;
  }

  function entryMarkup(entry, index, count) {
    const isLink = entry.marker === "link";
    return `<fieldset class="admin-fieldset calendar-editor-row" data-calendar-item="${index}">
      <legend>${isLink ? "Periodo o nota" : "Evento"} ${index + 1}</legend>
      <div class="admin-form-grid">
        <label>Tipo<select data-calendar-marker><option value="diamond"${isLink ? "" : " selected"}>Evento</option><option value="link"${isLink ? " selected" : ""}>Periodo o nota</option></select></label>
        <label class="form-span">Data o testo<input data-calendar-text required maxlength="200" value="${escapeHtml(entry.text)}" placeholder="Es. Lunedì 08 della Prima Luna, 271 dr"></label>
        ${isLink ? "" : `<label class="form-span">Descrizione <small>Ctrl+B per il grassetto</small><textarea data-calendar-description rows="3" placeholder="Descrizione dell'evento">${escapeHtml(entry.description)}</textarea></label>
        <label class="alive-toggle form-span calendar-current-toggle"><input data-calendar-current type="checkbox"${entry.current === true ? " checked" : ""}><span><strong>Tempo attuale</strong><small>Segna questo evento come momento presente.</small></span></label>`}
      </div>
      <div class="calendar-group-list">
        ${readGroups(entry).map(groupMarkup).join("")}
        <button class="admin-button secondary" type="button" data-calendar-add-group>Aggiungi gruppo di sessioni</button>
      </div>
      <div class="calendar-row-actions">
        <button class="record-action" type="button" data-calendar-move="-1" aria-label="Sposta su" title="Sposta su"${index === 0 ? " disabled" : ""}>↑</button>
        <button class="record-action" type="button" data-calendar-move="1" aria-label="Sposta giù" title="Sposta giù"${index === count - 1 ? " disabled" : ""}>↓</button>
        <button class="record-action danger" type="button" data-calendar-remove aria-label="Rimuovi elemento" title="Rimuovi">×</button>
      </div>
    </fieldset>`;
  }

  function render(nextCalendar = calendar) {
    calendar = nextCalendar;
    currentLabelInput.value = String(calendar.currentLabel || "Tempo attuale");
    list.innerHTML = calendar.timeline.length
      ? calendar.timeline.map((entry, index) => entryMarkup(entry, index, calendar.timeline.length)).join("")
      : '<p class="empty-state">La cronologia è vuota. Aggiungi un evento o un periodo.</p>';
  }

  function collect() {
    const timeline = [...list.querySelectorAll("[data-calendar-item]")].map(row => {
      const marker = row.querySelector("[data-calendar-marker]").value;
      const entry = {
        marker,
        text: row.querySelector("[data-calendar-text]").value.trim()
      };
      const sessionGroups = [...row.querySelectorAll("[data-calendar-session-group]")].map(group => ({
        adventureId: group.querySelector("[data-calendar-session-adventure]").value,
        dates: [...group.querySelectorAll("[data-calendar-session-date]")].map(input => input.value)
      }));
      if (sessionGroups.length) entry.sessionGroups = sessionGroups;
      if (marker === "diamond") {
        entry.current = row.querySelector("[data-calendar-current]").checked;
        entry.description = row.querySelector("[data-calendar-description]").value.trim();
      }
      return entry;
    });
    return { currentLabel: currentLabelInput.value.trim(), timeline };
  }

  async function load() {
    const [data, adventureData] = await Promise.all([
      editor.read(),
      LocalRepository.catalog.read("adventures")
    ]);
    if (!data || !Array.isArray(data.timeline)) throw new Error("Il calendario deve contenere l’elenco timeline.");
    adventures = (Array.isArray(adventureData?.adventures) ? adventureData.adventures : [])
      .filter(adventure => typeof adventure?.id === "string" && typeof adventure.title === "string");
    calendar = {
      ...data,
      currentLabel: String(data.currentLabel || "Tempo attuale"),
      timeline: data.timeline.map(entry => ({
        marker: entry?.marker === "link" ? "link" : "diamond",
        text: String(entry?.text || ""),
        current: entry?.marker !== "link" && entry?.current === true,
        description: entry?.marker === "link" ? "" : String(entry?.description || ""),
        sessionGroups: readGroups(entry)
      }))
    };
    render();
    setMessage("");
  }

  async function save(event) {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const nextCalendar = collect();
    if (!nextCalendar.currentLabel) {
      setMessage("Inserisci l’etichetta del tempo attuale.", "error");
      return;
    }
    const blank = nextCalendar.timeline.findIndex(entry => !entry.text);
    if (blank >= 0) {
      setMessage(`Inserisci il testo dell’elemento ${blank + 1}.`, "error");
      return;
    }
    if (nextCalendar.timeline.filter(entry => entry.current).length > 1) {
      setMessage("Puoi indicare un solo evento come tempo attuale.", "error");
      return;
    }
    for (const entry of nextCalendar.timeline) {
      if (!entry.sessionGroups) continue;
      entry.sessionGroups = entry.sessionGroups.filter(group => group.dates.length)
        .map(group => ({ ...group, dates: [...new Set(group.dates)].sort() }));
    }
    try {
      await editor.save({ ...calendar, ...nextCalendar });
      render({ ...calendar, ...nextCalendar });
      setMessage("Calendario aggiornato.", "success");
    } catch (error) {
      setMessage(`Salvataggio non riuscito: ${error.message}`, "error");
    }
  }

  function addEntry(marker) {
    const nextCalendar = collect();
    nextCalendar.timeline.push({ marker, text: "", current: false, description: "" });
    render(nextCalendar);
    list.lastElementChild?.querySelector("[data-calendar-text]")?.focus();
  }

  function handleListClick(event) {
    const row = event.target.closest("[data-calendar-item]");
    if (!row) return;
    const index = Number(row.dataset.calendarItem);
    const nextCalendar = collect();
    const entry = nextCalendar.timeline[index];
    if (event.target.closest("[data-calendar-add-group]")) {
      entry.sessionGroups = [...(entry.sessionGroups || []), { adventureId: "", dates: [""] }];
      render(nextCalendar);
      const groups = list.children[index]?.querySelectorAll("[data-calendar-session-group]");
      if (groups?.length) groups[groups.length - 1].querySelector("[data-calendar-session-adventure]").focus();
      return;
    }
    const groupElement = event.target.closest("[data-calendar-session-group]");
    const groupIndex = Number(groupElement?.dataset.calendarSessionGroup);
    const group = entry.sessionGroups?.[groupIndex];
    if (event.target.closest("[data-calendar-add-date]")) {
      group.dates.push("");
      render(nextCalendar);
      const inputs = list.children[index]?.querySelectorAll(`[data-calendar-session-group="${groupIndex}"] [data-calendar-session-date]`);
      if (inputs?.length) inputs[inputs.length - 1].focus();
      return;
    }
    const removeDate = event.target.closest("[data-calendar-remove-date]");
    if (removeDate) {
      group.dates.splice(Number(removeDate.dataset.calendarRemoveDate), 1);
      render(nextCalendar);
      return;
    }
    if (event.target.closest("[data-calendar-remove-group]")) {
      entry.sessionGroups.splice(groupIndex, 1);
      render(nextCalendar);
      return;
    }
    if (event.target.closest("[data-calendar-remove]")) {
      nextCalendar.timeline.splice(index, 1);
    } else {
      const move = Number(event.target.closest("[data-calendar-move]")?.dataset.calendarMove);
      const target = index + move;
      if (!Number.isInteger(move) || target < 0 || target >= nextCalendar.timeline.length) return;
      [nextCalendar.timeline[index], nextCalendar.timeline[target]] = [nextCalendar.timeline[target], nextCalendar.timeline[index]];
    }
    render(nextCalendar);
  }

  function handleListChange(event) {
    if (event.target.matches("[data-calendar-current]") && event.target.checked) {
      list.querySelectorAll("[data-calendar-current]").forEach(checkbox => {
        if (checkbox !== event.target) checkbox.checked = false;
      });
      return;
    }
    if (event.target.matches("[data-calendar-marker]")) render(collect());
  }

  function init() {
    form.addEventListener("submit", save);
    addEventButton.addEventListener("click", () => addEntry("diamond"));
    addLinkButton.addEventListener("click", () => addEntry("link"));
    list.addEventListener("click", handleListClick);
    list.addEventListener("change", handleListChange);
    list.addEventListener("keydown", event => {
      const input = event.target;
      if (!input.matches("[data-calendar-description]") || !(event.ctrlKey || event.metaKey)
        || event.altKey || event.shiftKey || event.key.toLowerCase() !== "b") return;
      event.preventDefault();
      const { selectionStart: start, selectionEnd: end, value } = input;
      const selected = value.slice(start, end);
      if (selected && value.slice(start - 2, start) === "**" && value.slice(end, end + 2) === "**") {
        input.setRangeText(selected, start - 2, end + 2, "select");
      } else {
        input.setRangeText(`**${selected}**`, start, end, "end");
        input.setSelectionRange(start + 2, end + 2);
      }
    });
  }

  window.CalendarAdmin = { init, load };
})();
