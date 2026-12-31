(() => {
  const path = "assets/data/luoghi.json";
  const editor = LocalRepository.createFormEditor(path, report);

  const { isVisible, isItemPreset, itemPresetData, isConsumable } = window.LetherelContent;
  const reserved = new Set("confraternita regno luoghi personaggi taverna calendario rovere distretti avventure ost players info casate cassa bacheca".split(" "));
  const form = document.getElementById("place-form");
  const list = document.getElementById("place-list");
  const message = document.getElementById("place-message");
  const zones = document.getElementById("place-zones");
  const picker = document.getElementById("place-character-picker");
  const selectedList = document.getElementById("place-characters");
  const adventurePicker = document.getElementById("place-adventure-picker");
  const adventureList = document.getElementById("place-adventures");
  const itemPicker = document.getElementById("place-item-picker");
  const itemList = document.getElementById("place-items");
  const importer = document.getElementById("place-import");
  const submit = document.getElementById("place-submit");
  const cancel = document.getElementById("place-cancel");
  const title = document.getElementById("place-title");
  const field = name => form.elements.namedItem(name);
  let data = { places: [] };
  let cards = new Map();
  let adventures = new Map();
  let presets = new Map();
  let selected = [];
  let selectedAdventures = [];
  let items = [];
  let editingId = null;
  let busy = false;
  const textFields = ["races", "description", "authority", "activitiesAndResources", "nearestPortal"];

  function report(text, kind = "") {
    message.textContent = text;
    message.dataset.kind = kind;
  }

  function text(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  function key(value) {
    return value.normalize("NFC").toLocaleLowerCase("it");
  }

  function readPopulation(value) {
    if (typeof value === "string") {
      const digits = value.trim();
      if (!digits) return undefined;
      value = /^\d+$/.test(digits) ? Number(digits) : NaN;
    }
    if (value == null) return undefined;
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error("Inserisci la popolazione come numero intero da 0 in su, senza separatori.");
    }
    return value;
  }

  function buildPlace(raw, entries, existingId = null) {
    const name = text(raw?.name);
    const zoneName = text(raw?.zone);
    if (!name || !zoneName) throw new Error("Ogni luogo deve avere un nome e una zona.");
    const zone = entries.find(place => key(place.zone) === key(zoneName))?.zone || zoneName;
    const suppliedId = text(raw?.id);
    const slug = key(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    let id = existingId || suppliedId || slug || "luogo";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error(`Identificativo non valido: ${id}.`);
    if (!existingId && !suppliedId) {
      const base = id;
      for (let suffix = 2; reserved.has(id) || entries.some(place => place.id === id); suffix++) id = `${base}-${suffix}`;
    }
    if (reserved.has(id)) throw new Error(`L’identificativo ${id} è già usato dal sito.`);
    const image = text(raw.image).replace(/\\/g, "/");
    if (image && !/^\.\/(?!\/)/.test(image)) throw new Error("L’immagine deve avere un percorso relativo che inizia con ./.");
    if (raw.characters != null && !Array.isArray(raw.characters)) throw new Error("Il campo characters deve essere una lista di schede JSON.");
    const characters = [...new Set((raw.characters || []).map(text))];
    if (characters.some(file => !/^[^/\\]+\.json$/i.test(file))) throw new Error("Usa i nomi dei file JSON delle schede in characters.");
    const previous = entries.find(place => place.id === id);
    const rawItems = raw.items ?? previous?.items ?? [];
    if (!Array.isArray(rawItems) || rawItems.some(item => !text(item?.presetId) || !text(item.data?.name))) {
      throw new Error("Ogni oggetto deve avere un presetId e una scheda con il nome.");
    }
    const { population = previous?.population, adventureIds = previous?.adventureIds ?? [] } = raw;
    if (!Array.isArray(adventureIds) || adventureIds.some(id => !text(id))) {
      throw new Error("Il campo adventureIds deve essere una lista di identificativi di avventure.");
    }
    const linkedAdventures = [...new Set(adventureIds.map(text))];
    const details = Object.fromEntries(textFields.map(name => [
      name, text(Object.hasOwn(raw, name) ? raw[name] : previous?.[name]) || undefined
    ]));
    return {
      id, name, zone, image, characters, items: rawItems,
      population: readPopulation(population),
      ...details,
      adventureIds: linkedAdventures.length ? linkedAdventures : undefined
    };
  }

  function button(label, action, disabled = false) {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "admin-button secondary";
    element.textContent = label;
    element.disabled = disabled;
    element.addEventListener("click", () => { if (!busy) action(); });
    return element;
  }

  function renderReferencePicker(control, placeholder, options, selection) {
    const value = control.value;
    control.replaceChildren(new Option(placeholder, ""));
    for (const [id, name] of options) {
      if (!selection.includes(id)) control.add(new Option(name, id));
    }
    if ([...control.options].some(option => option.value === value)) control.value = value;
  }

  function renderSelection() {
    renderReferencePicker(picker, "Scegli un personaggio", cards, selected);
    renderOrderedList(selectedList, selected, file => cards.get(file) || `Scheda non disponibile (${file})`, renderSelection);
  }

  function renderAdventures() {
    renderReferencePicker(adventurePicker, "Scegli un’avventura", adventures, selectedAdventures);
    renderOrderedList(adventureList, selectedAdventures, id => adventures.get(id) || `Avventura non disponibile (${id})`, renderAdventures);
  }

  function renderItems() {
    const value = itemPicker.value;
    itemPicker.replaceChildren(new Option("Scegli una carta", ""));
    for (const [id, preset] of presets) {
      if (!items.some(item => item.presetId === id)) itemPicker.add(new Option(preset.title || preset.data.name, id));
    }
    if ([...itemPicker.options].some(option => option.value === value)) itemPicker.value = value;
    renderOrderedList(itemList, items, item => presets.get(item.presetId)?.data.name || item.data.name, renderItems);
  }

  function renderOrderedList(targetList, entries, labelFor, refresh) {
    targetList.replaceChildren();
    entries.forEach((entry, index) => {
      const item = document.createElement("li");
      item.className = "record-row";
      const name = document.createElement("span");
      name.textContent = labelFor(entry);
      const controls = document.createElement("div");
      controls.className = "record-actions";
      for (const [delta, label, arrow] of [[-1, "su", "↑"], [1, "giù", "↓"]]) {
        const target = index + delta;
        const move = button(arrow, () => {
          [entries[index], entries[target]] = [entries[target], entries[index]];
          refresh();
        }, target < 0 || target >= entries.length);
        move.setAttribute("aria-label", `Sposta ${name.textContent} ${label}`);
        controls.append(move);
      }
      controls.append(button("Rimuovi", () => { entries.splice(index, 1); refresh(); }));
      item.append(name, controls);
      targetList.append(item);
    });
  }

  function renderList() {
    zones.replaceChildren(...[...new Set(data.places.map(place => place.zone))].map(zone => new Option(zone, zone)));
    list.replaceChildren();
    if (!data.places.length) list.textContent = "Nessun luogo registrato.";
    for (const place of data.places) {
      const row = document.createElement("article");
      row.className = "record-row";
      const copy = document.createElement("div");
      copy.className = "record-copy";
      const name = document.createElement("strong");
      name.textContent = place.name;
      const zone = document.createElement("small");
      zone.textContent = place.zone;
      copy.append(name, zone);
      const controls = document.createElement("div");
      controls.className = "record-actions";
      controls.append(button("Modifica", () => edit(place)), button("Rimuovi", () => {
        if (window.confirm(`Rimuovere ${place.name} dai Luoghi del mondo?`)) {
          persist(data.places.filter(entry => entry.id !== place.id), "Luogo rimosso.", editingId === place.id);
        }
      }));
      row.append(copy, controls);
      list.append(row);
    }
  }

  function edit(place = null) {
    editingId = place?.id || null;
    form.reset();
    field("name").value = place?.name || "";
    field("zone").value = place?.zone || "";
    field("population").value = place?.population ?? "";
    for (const name of textFields) field(name).value = place?.[name] || "";
    field("image").value = place?.image || "";
    selected = [...(place?.characters || [])];
    selectedAdventures = Array.isArray(place?.adventureIds) ? [...place.adventureIds] : [];
    items = [...(place?.items || [])];
    title.textContent = place ? `Modifica ${place.name}` : "Nuovo luogo";
    cancel.hidden = !place;
    renderSelection();
    renderAdventures();
    renderItems();
    if (place) form.scrollIntoView({ block: "start" });
  }

  async function load() {
    if (busy) return;
    const [stored, characters, storedPresets, register] = await Promise.all([
      editor.read(),
      LocalRepository.catalog.characters(),
      LocalRepository.catalog.presets(),
      LocalRepository.catalog.read("adventures")
    ]);
    if (!Array.isArray(stored?.places)) throw new Error("Il JSON dei luoghi non contiene l’elenco places.");
    cards = new Map(characters.entries.filter(entry => text(entry.data?.nome))
      .map(({ file, data }) => [file, text(data.nome)]).sort((left, right) => left[1].localeCompare(right[1], "it")));
    presets = new Map(storedPresets.filter(preset => isItemPreset(preset) && text(preset.data.name))
      .map(preset => [preset.id, preset]));
    adventures = new Map(register.adventures.filter(adventure => text(adventure?.id) && text(adventure.title))
      .map(adventure => [
        adventure.id,
        `${adventure.title}${adventure.subtitle ? ` (${adventure.subtitle})` : ""}${isVisible(adventure) ? "" : " · Nascosta"}`
      ]));
    if (editor.changed && editingId !== null) edit();
    data = stored;
    renderList();
    renderSelection();
    renderAdventures();
    renderItems();
  }

  async function persist(places, success, reset = true) {
    if (busy) return;
    busy = true;
    submit.disabled = true;
    try {
      const next = { ...data, places };
      if (!await editor.save(next)) return;
      data = next;
      if (reset) edit();
      renderList();
      report(success, "success");
    } catch (error) {
      report(`Salvataggio non riuscito: ${error.message}`, "error");
    } finally {
      busy = false;
      submit.disabled = false;
    }
  }

  async function importPlaces() {
    const file = importer.files[0];
    importer.value = "";
    if (!file || busy) return;
    try {
      const raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
      const entries = Array.isArray(raw?.places) ? raw.places : Array.isArray(raw) ? raw : [raw];
      if (!entries.length) throw new Error("Il file non contiene luoghi.");
      const next = [...data.places];
      for (const entry of entries) {
        const place = buildPlace(entry, next);
        const index = next.findIndex(item => item.id === place.id);
        if (index < 0) next.push(place);
        else next[index] = place;
      }
      await persist(next, "Luoghi importati.");
    } catch (error) {
      report(`Importazione non riuscita: ${error.message}`, "error");
    }
  }

  function init() {
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (busy) return;
      try {
        const place = buildPlace({
          name: field("name").value, zone: field("zone").value,
          population: field("population").value === "" ? null : field("population").valueAsNumber,
          ...Object.fromEntries(textFields.map(name => [name, field(name).value])),
          adventureIds: selectedAdventures,
          image: field("image").value, characters: selected, items
        }, data.places, editingId);
        const next = editingId
          ? data.places.map(entry => entry.id === editingId ? place : entry)
          : [...data.places, place];
        persist(next, "Luogo salvato.");
      } catch (error) {
        report(error.message, "error");
      }
    });
    cancel.addEventListener("click", () => { if (!busy) edit(); });
    importer.addEventListener("change", importPlaces);
    document.getElementById("place-add-adventure").addEventListener("click", () => {
      const id = adventurePicker.value;
      if (busy || !adventures.has(id) || selectedAdventures.includes(id)) return;
      selectedAdventures.push(id);
      renderAdventures();
    });
    document.getElementById("place-add-character").addEventListener("click", () => {
      if (busy || !cards.has(picker.value) || selected.includes(picker.value)) return;
      selected.push(picker.value);
      renderSelection();
    });
    document.getElementById("place-add-item").addEventListener("click", () => {
      const preset = presets.get(itemPicker.value);
      if (busy || !preset || items.some(item => item.presetId === preset.id)) return;
      const consumable = isConsumable(preset.data);
      items.push({ presetId: preset.id, color: consumable ? "#a92e35" : "#a0d2ff", data: itemPresetData(preset) });
      renderItems();
    });
  }

  window.PlacesAdmin = { init, load };
})();
