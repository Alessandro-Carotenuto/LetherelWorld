(() => {
  const { dataPath, imagePath, blank, normalize, positioned, houseNames, fromProject, resolvePlace, mount } = window.LetherelInteractiveMap;
  const { symbols } = window.LetherelMapMarker;
  const { download } = window.LetherelMapmakerFiles;
  const { jsonVersion, assertVersion, withWriteLock, writeFile } = window.LetherelLocalFileWrite;
  const byId = id => document.getElementById(id);
  const field = name => byId(`interactive-${name}`);
  const map = field("preview");
  const stage = field("viewport");
  const list = field("list");
  const layerToggle = field("show-markers");
  const pagePicker = field("place");
  const housePicker = field("house");
  const positionButton = field("position");
  const saveButton = field("save");
  const reloadButton = field("reload");
  const tabs = [byId("cartography-tab"), field("tab")];
  const adminView = new URLSearchParams(location.search).get("admin") === "1";
  const storageKey = "letherel-interactive-map-draft";
  const filename = dataPath.split("/").at(-1);
  let data = blank();
  const knownHouses = new Map();
  let places = [];
  let selectedId = "";
  let placing = false;
  let loading;
  let backingFile;
  let baseVersion;
  let renderMap;
  let adminTools;
  let releaseViewport;

  function report(message) {
    field("status").textContent = message;
  }

  function selectedMarker() {
    return data.markers.find(marker => marker.id === selectedId);
  }

  function renderPreview() {
    renderMap(data, places, { onSelect: selectMarker, selectedId });
    adminTools?.update(data);
  }

  function rememberDraft() {
    try { localStorage.setItem(storageKey, JSON.stringify({ data, baseVersion })); }
    catch { report("Il browser non può salvare la bozza. Puoi esportarla come JSON."); }
  }

  function markerLabel(marker) {
    return `${marker.name || symbols[marker.type].label}${marker.visible ? "" : " (nascosto)"}`;
  }

  function renderList() {
    list.replaceChildren(...data.markers.map(marker => new Option(markerLabel(marker), marker.id)));
    list.value = selectedId;
  }

  function updateLinkStatus(marker) {
    const place = resolvePlace(marker, places);
    field("link-status").textContent = place
      ? `Apre la pagina di ${place.name}${marker.placeId ? "." : " (abbinamento per nome)."}`
      : "Nessuna pagina collegata.";
  }

  function setPlacing(active) {
    if (active) adminTools?.cancelInteraction();
    if (placing && !active) report("");
    placing = active;
    map.classList.toggle("placing", active);
    const marker = selectedMarker();
    positionButton.textContent = active ? "Annulla posizione" : marker && positioned(marker) ? "Sposta" : "Posiziona";
    if (active) report("Scegli un punto sulla mappa.");
  }

  function selectMarker(id) {
    selectedId = id;
    list.value = id;
    const marker = selectedMarker();
    field("fields").hidden = !marker;
    setPlacing(false);
    for (const pin of map.querySelectorAll("[data-marker-id]")) {
      const current = pin.dataset.markerId === id;
      pin.classList.toggle("selected", current);
      pin.setAttribute("aria-pressed", String(current));
    }
    if (!marker) return;
    field("name").value = marker.name;
    field("type").value = marker.type;
    housePicker.value = marker.house;
    field("size").value = marker.iconSize;
    field("size-value").textContent = `${marker.iconSize} px`;
    field("visible").checked = marker.visible;
    field("show-name").checked = marker.showName;
    pagePicker.replaceChildren(new Option("Abbina per nome", ""), ...places.map(place => new Option(place.name, place.id)));
    if (marker.placeId && !places.some(place => place.id === marker.placeId)) {
      pagePicker.add(new Option(`Pagina non disponibile (${marker.placeId})`, marker.placeId));
    }
    pagePicker.value = marker.placeId;
    updateLinkStatus(marker);
  }

  function setData(next) {
    data = next;
    const names = new Set([...houseNames(data.markers), ...data.markers.map(marker => marker.house).filter(Boolean)]);
    housePicker.replaceChildren(new Option("Nessuna casata", ""), ...[...names].map(name => new Option(name, name)));
    layerToggle.checked = data.markersVisible;
    renderList();
    selectMarker(data.markers[0]?.id || "");
    renderPreview();
  }

  async function loadJson(path) {
    const response = await fetch(`../${path}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  async function load() {
    renderMap = mount(map, `../${imagePath}`);
    releaseViewport = window.LetherelInteractiveViewport.mount({
      stage, map, toolbar: field("toolbar"), panel: field("panel")
    });
    report("Carico la mappa interattiva…");
    const [site, catalog, admin] = await Promise.allSettled([
      loadJson(dataPath).then(value => ({ data: normalize(value), version: jsonVersion(value) })),
      loadJson("assets/data/luoghi.json"),
      adminView ? import(new URL("../local-admin/js/map-tools.js?v=20261206-percorsi", document.baseURI).href) : null
    ]);
    if (admin.status === "fulfilled" && admin.value) {
      adminTools = admin.value.mountMapTools({
        map, stage, pointAt, download,
        sidebar: field("panel").querySelector(".sidebar"),
        cancelPlacement: () => setPlacing(false)
      });
    }
    if (site.status === "fulfilled") {
      baseVersion = site.value.version;
      for (const { id, house } of site.value.data.markers) knownHouses.set(id, house);
    }
    if (catalog.status === "fulfilled" && Array.isArray(catalog.value.places)) {
      places = catalog.value.places.filter(place => place?.id && place.name);
    }
    let draft;
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        const saved = JSON.parse(stored);
        draft = normalize(saved.data || saved, knownHouses);
        if (saved.data) baseVersion = typeof saved.baseVersion === "string" ? saved.baseVersion : undefined;
      }
    } catch { /* Il file del sito resta disponibile anche senza una bozza valida. */ }
    setData(draft || (site.status === "fulfilled" ? site.value.data : blank()));
    for (const input of [field("add"), list, layerToggle, field("export"), saveButton]) input.disabled = false;
    if (admin.status === "rejected") report("Strumenti di Local Admin non disponibili. Apri World Mapmaker dal sito locale.");
    else if (draft) report("Bozza locale ripristinata.");
    else if (site.status === "rejected") report("Mappa del sito non disponibile. Apri un JSON o avvia LetherelWorld in locale.");
    else report("");
  }

  function showTab(index, focus = false) {
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.tabIndex = active ? 0 : -1;
      tab.setAttribute("aria-selected", String(active));
      byId(tab.getAttribute("aria-controls")).hidden = !active;
    });
    byId("cartography-actions").hidden = index === 1;
    field("actions").hidden = index === 0;
    if (focus) tabs[index].focus();
    if (index === 1) loading ||= load();
    else {
      releaseViewport?.();
      adminTools?.cancelInteraction();
      document.dispatchEvent(new Event("mapmaker:cartographyshown"));
    }
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => showTab(index));
    tab.addEventListener("keydown", event => {
      let next;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") next = 1 - index;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = 1;
      else return;
      event.preventDefault();
      showTab(next, true);
    });
  });

  list.addEventListener("change", () => selectMarker(list.value));
  layerToggle.addEventListener("change", () => {
    data.markersVisible = layerToggle.checked;
    renderPreview();
    rememberDraft();
  });

  field("add").addEventListener("click", () => {
    const id = `pin-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    data.markers.push({ id, name: "", type: "city", house: "", x: null, y: null, iconSize: 28, visible: true, showName: false, placeId: "" });
    data.markersVisible = layerToggle.checked = true;
    renderList();
    selectMarker(id);
    renderPreview();
    setPlacing(true);
    field("name").focus();
    rememberDraft();
  });

  for (const [type, symbol] of Object.entries(symbols)) field("type").add(new Option(symbol.label, type));
  for (const [control, key, read] of [
    ["name", "name", input => input.value.trim()],
    ["type", "type", input => input.value],
    ["house", "house", input => input.value],
    ["size", "iconSize", input => Number(input.value)],
    ["place", "placeId", input => input.value],
    ["visible", "visible", input => input.checked],
    ["show-name", "showName", input => input.checked]
  ]) {
    field(control).addEventListener("input", event => {
      const marker = selectedMarker();
      if (!marker) return;
      marker[key] = read(event.currentTarget);
      list.selectedOptions[0].textContent = markerLabel(marker);
      field("size-value").textContent = `${marker.iconSize} px`;
      updateLinkStatus(marker);
      renderPreview();
      rememberDraft();
    });
  }

  positionButton.addEventListener("click", () => setPlacing(!placing));
  field("panel").addEventListener("keydown", event => {
    if (event.key === "Escape" && placing) setPlacing(false);
  });
  function pointAt(event, rect = map.getBoundingClientRect()) {
    const coordinate = (value, start, size) => Math.round(Math.max(0, Math.min(1, (value - start) / size)) * 1e8) / 1e8;
    return { x: coordinate(event.clientX, rect.left, rect.width), y: coordinate(event.clientY, rect.top, rect.height) };
  }

  map.addEventListener("click", event => {
    if (!placing) return;
    Object.assign(selectedMarker(), pointAt(event));
    setPlacing(false);
    renderPreview();
    report("Posizione aggiornata.");
    rememberDraft();
  });

  field("delete").addEventListener("click", () => {
    data.markers = data.markers.filter(marker => marker.id !== selectedId);
    setData(data);
    report("Luogo rimosso dalla mappa.");
    rememberDraft();
  });

  const upload = field("upload");
  field("open").addEventListener("click", () => upload.click());
  upload.addEventListener("change", async () => {
    const file = upload.files[0];
    upload.value = "";
    if (!file) return;
    await loading;
    try {
      const imported = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
      const isProject = Array.isArray(imported?.locations);
      setData(isProject ? fromProject(imported, knownHouses) : normalize(imported, knownHouses));
      report(isProject ? "Luoghi importati. Controlla la posizione sullo sfondo classico." : "Mappa interattiva aperta.");
      rememberDraft();
    } catch (error) {
      report(`Importazione non riuscita. ${error.message}`);
    }
  });

  const serialize = () => `${JSON.stringify(data, null, 2)}\n`;
  field("export").addEventListener("click", () => {
    download(new Blob([serialize()], { type: "application/json" }), filename);
  });

  async function connectSite() {
    const root = await window.showDirectoryPicker({ id: "letherel-interactive-map", mode: "readwrite" });
    const assets = await root.getDirectoryHandle("assets");
    const directory = await assets.getDirectoryHandle("data");
    await directory.getFileHandle("luoghi.json");
    return directory.getFileHandle(filename);
  }

  async function readBackingFile() {
    return JSON.parse(await (await backingFile.getFile()).text());
  }

  reloadButton.addEventListener("click", async () => {
    if (!window.confirm("Sostituire la bozza con la mappa salvata? Puoi esportare prima la bozza in JSON.")) return;
    reloadButton.disabled = saveButton.disabled = true;
    try {
      const current = backingFile ? await readBackingFile() : await loadJson(dataPath);
      setData(normalize(current, knownHouses));
      baseVersion = jsonVersion(current);
      rememberDraft();
      reloadButton.hidden = true;
      report("Mappa salvata ricaricata.");
    } catch (error) {
      report(`Ricaricamento non riuscito: ${error.message}`);
    } finally {
      reloadButton.disabled = saveButton.disabled = false;
    }
  });

  saveButton.addEventListener("click", async () => {
    if (typeof window.showDirectoryPicker !== "function") {
      report(`Esporta il JSON e sostituisci ${dataPath}, oppure apri World Mapmaker in Chrome o Edge per salvare direttamente.`);
      return;
    }
    const snapshot = serialize();
    saveButton.disabled = true;
    try {
      backingFile ||= await connectSite();
      const saved = await withWriteLock(async () => {
        const current = await readBackingFile();
        if (baseVersion === undefined) {
          if (!window.confirm("La versione di partenza non è disponibile. Sostituire la mappa nella cartella collegata?")) return false;
        } else if (jsonVersion(current) !== baseVersion) {
          reloadButton.hidden = false;
          assertVersion(current, baseVersion);
        }
        await writeFile(backingFile, snapshot);
        baseVersion = jsonVersion(JSON.parse(snapshot));
        return true;
      });
      if (!saved) return;
      reloadButton.hidden = true;
      rememberDraft();
      report(serialize() === snapshot
        ? "Mappa salvata. Ricarica Luoghi del mondo in locale per vederla."
        : "Mappa salvata. Hai altre modifiche nella bozza.");
    } catch (error) {
      if (error.name === "NotFoundError") {
        backingFile = null;
        report(`Seleziona la cartella principale di LetherelWorld, che contiene ${dataPath}.`);
      } else if (error.name !== "AbortError") {
        if (error.name === "NotAllowedError") backingFile = null;
        report(`Salvataggio non riuscito. ${error.message}`);
      }
    } finally {
      saveButton.disabled = false;
    }
  });

  if (location.hash === "#interactive") showTab(1);
})();
