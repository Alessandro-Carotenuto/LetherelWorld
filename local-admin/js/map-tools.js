const storageKey = "letherel-interactive-map-admin";
const configType = "letherel-map-tools";
const kilometersPerUnit = { km: 1, m: 0.001, miglia: 1.609344 };
const units = new Set(Object.keys(kilometersPerUnit));
const numberFormat = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 });
const inBounds = value => Number.isFinite(value) && value >= 0 && value <= 1;
const positioned = point => inBounds(point?.x) && inBounds(point?.y);

function formatWalkingTime(kilometers) {
  const totalMinutes = Math.round(kilometers / 4 * 60);
  if (!Number.isSafeInteger(totalMinutes)) return "";
  const minutesPerDay = 8 * 60;
  const days = Math.floor(totalMinutes / minutesPerDay);
  const hours = Math.floor(totalMinutes % minutesPerDay / 60);
  const minutes = totalMinutes % 60;
  const parts = [];
  if (days) parts.push(`${days} ${days === 1 ? "giorno" : "giorni"}`);
  if (hours) parts.push(`${hours} h`);
  if (minutes || !parts.length) parts.push(`${minutes} min`);
  return parts.join(" · ");
}

function defaultConfig() {
  const { width, height, points } = window.LETHEREL_MAPMAKER_PORTALS;
  return {
    type: configType, portalsVisible: true, snap: true, calibration: null,
    portals: points.map(([x, y], index) => ({
      id: `portal-${index + 1}`, name: `Portale ${index + 1}`,
      x: x / width, y: y / height, visible: true, showName: false
    }))
  };
}

function readConfig(config) {
  if (config?.type !== configType || !Array.isArray(config.portals)) {
    throw new Error("Scegli un file di impostazioni della mappa privata.");
  }
  const ids = new Set();
  const portals = config.portals.map(portal => {
    if (typeof portal?.id !== "string" || !portal.id || ids.has(portal.id)
        || (!positioned(portal) && !(portal.x === null && portal.y === null))) {
      throw new Error("Il file contiene un portale non valido.");
    }
    ids.add(portal.id);
    return {
      id: portal.id, name: typeof portal.name === "string" ? portal.name.trim().slice(0, 100) : "",
      x: portal.x, y: portal.y, visible: portal.visible !== false, showName: portal.showName === true
    };
  });
  const calibration = config.calibration;
  if (calibration != null && (!Number.isFinite(calibration.distance) || calibration.distance <= 0
      || !Number.isFinite(calibration.pixels) || calibration.pixels <= 0 || !units.has(calibration.unit))) {
    throw new Error("La scala della mappa non è valida.");
  }
  return {
    type: configType, portals,
    portalsVisible: config.portalsVisible !== false,
    snap: config.snap !== false,
    calibration: calibration == null ? null : {
      distance: calibration.distance, pixels: calibration.pixels, unit: calibration.unit
    }
  };
}

function restoreConfig() {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored) return readConfig(JSON.parse(stored));
  } catch { /* Il preset rimane disponibile se le impostazioni non sono leggibili. */ }
  return defaultConfig();
}

export function mountMapTools({ map, stage, sidebar, pointAt, cancelPlacement, download }) {
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("../css/map-tools.css?v=20261206-percorsi", import.meta.url).href;
  document.head.append(stylesheet);
  const portalPanel = document.createElement("section");
  portalPanel.className = "admin-portal-panel interactive-controls";
  portalPanel.innerHTML = `
    <h2>Portali</h2>
    <label class="layer-toggle"><input data-portals-visible type="checkbox"> Mostra il livello dei portali</label>
    <label>Portali sulla mappa <select data-portal-list class="text-input"></select></label>
    <button data-portal-add class="button subtle" type="button">+ Aggiungi portale</button>
    <fieldset data-portal-edit class="interactive-fields" hidden>
      <legend>Modifica portale</legend>
      <label>Nome <input data-portal-name class="text-input" maxlength="100"></label>
      <label class="layer-toggle"><input data-portal-visible type="checkbox"> Mostra sulla mappa</label>
      <label class="layer-toggle"><input data-portal-label type="checkbox"> Mostra sempre il nome</label>
      <div class="interactive-marker-actions">
        <button data-portal-position class="button subtle" type="button">Posiziona</button>
        <button data-portal-delete class="text-button danger" type="button">Elimina</button>
      </div>
    </fieldset>`;
  sidebar.prepend(portalPanel);
  const portalControl = name => portalPanel.querySelector(`[data-portal-${name}]`);
  const portalList = portalControl("list");
  const portalPosition = portalControl("position");

  const ruler = document.createElement("section");
  ruler.className = "admin-map-ruler";
  ruler.setAttribute("aria-label", "Misuratore della mappa");
  ruler.innerHTML = `
    <div class="admin-ruler-row">
      <button data-measure class="button subtle" type="button" aria-pressed="false">Misura distanza</button>
      <button data-close-measure class="button subtle" type="button" disabled>Chiudi misura</button>
      <label><input data-snap type="checkbox"> Aggancia a luoghi e portali</label>
    </div>
    <p data-result class="admin-ruler-result" role="status"></p>
    <p data-extend class="small-copy" hidden>Ctrl + clic sinistro per aggiungere una tappa.</p>
    <details>
      <summary>Scala e impostazioni</summary>
      <form data-scale-form class="admin-ruler-row">
        <label>Distanza nota <input data-distance class="text-input" type="number" step="any" min="0" required></label>
        <label>Unità <select data-unit class="text-input"><option>km</option><option>m</option><option>miglia</option></select></label>
        <button data-calibrate class="button subtle" type="submit" disabled>Salva scala</button>
      </form>
      <p data-scale class="small-copy"></p>
      <div class="admin-ruler-row">
        <button data-import class="button subtle" type="button">Importa impostazioni</button>
        <button data-export class="button subtle" type="button">Esporta impostazioni</button>
      </div>
      <input data-upload type="file" accept=".json,application/json" hidden>
    </details>
    <p data-status class="admin-ruler-status" role="status"></p>`;
  stage.before(ruler);
  const measureControl = name => ruler.querySelector(`[data-${name}]`);
  const { svgElement } = window.LetherelMapMarker;
  const image = map.querySelector(".interactive-map-image");
  const width = Number(image.getAttribute("width"));
  const height = Number(image.getAttribute("height"));
  const portalLayer = document.createElement("div");
  portalLayer.className = "admin-map-portals";
  portalLayer.setAttribute("role", "group");
  portalLayer.setAttribute("aria-label", "Portali");
  const overlay = svgElement("svg", {
    class: "admin-distance-overlay", viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true"
  });
  const tag = document.createElement("div");
  tag.className = "interactive-pin-name admin-distance-tag";
  tag.hidden = true;
  tag.setAttribute("aria-hidden", "true");
  const distanceLabel = document.createElement("span");
  const travelLabel = document.createElement("span");
  travelLabel.className = "admin-distance-travel";
  tag.append(distanceLabel, travelLabel);
  map.classList.add("with-admin-tools");
  image.after(portalLayer);
  map.append(overlay, tag);

  let config = restoreConfig();
  let atlas;
  let selectedId = "";
  let mode = "";
  let points = [];
  const tell = message => { measureControl("status").textContent = message; };
  const selectedPortal = () => config.portals.find(portal => portal.id === selectedId);
  const portalName = portal => portal.name || "Portale senza nome";
  const lengthInPixels = (a, b) => Math.hypot((b.x - a.x) * width, (b.y - a.y) * height);

  function remember() {
    try { localStorage.setItem(storageKey, JSON.stringify(config)); }
    catch { tell("Salvataggio nel browser non disponibile. Esporta le impostazioni per conservarle."); }
  }

  function renderPortals() {
    portalLayer.replaceChildren();
    if (!config.portalsVisible) return;
    for (const portal of config.portals) {
      if (!portal.visible || !positioned(portal)) continue;
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "interactive-pin admin-portal-pin";
      pin.classList.toggle("always-name", portal.showName);
      pin.classList.toggle("selected", portal.id === selectedId);
      pin.dataset.portalId = portal.id;
      pin.style.left = `${portal.x * 100}%`;
      pin.style.top = `${portal.y * 100}%`;
      pin.setAttribute("aria-label", portalName(portal));
      pin.setAttribute("aria-pressed", String(portal.id === selectedId));
      const dot = document.createElement("span");
      dot.className = "interactive-pin-icon admin-portal-dot";
      const label = document.createElement("span");
      label.className = "interactive-pin-name";
      label.textContent = portalName(portal);
      pin.append(dot, label);
      pin.addEventListener("click", () => selectPortal(portal.id));
      portalLayer.append(pin);
    }
  }

  function renderPortalList() {
    portalList.replaceChildren(new Option("Scegli un portale", ""), ...config.portals.map(portal =>
      new Option(portalName(portal) + (portal.visible ? "" : " (nascosto)"), portal.id)
    ));
    portalList.value = selectedId;
  }

  function selectPortal(id) {
    cancelPlacement();
    selectedId = id;
    portalList.value = id;
    const portal = selectedPortal();
    portalControl("edit").hidden = !portal;
    if (portal) {
      portalControl("name").value = portal.name;
      portalControl("visible").checked = portal.visible;
      portalControl("label").checked = portal.showName;
    }
    setMode("");
    for (const pin of portalLayer.children) {
      const selected = pin.dataset.portalId === id;
      pin.classList.toggle("selected", selected);
      pin.setAttribute("aria-pressed", String(selected));
    }
  }

  function setMode(next) {
    if (next) cancelPlacement();
    if (mode === "measure" && next !== "measure") points = [];
    mode = next;
    tell(next === "portal" ? "Scegli il punto in cui posizionare il portale." : "");
    map.classList.toggle("admin-map-picking", Boolean(next));
    measureControl("measure").setAttribute("aria-pressed", String(next === "measure"));
    portalPosition.textContent = next === "portal" ? "Annulla posizione"
      : positioned(selectedPortal()) ? "Sposta" : "Posiziona";
    renderMeasurement();
  }

  function renderLine(preview) {
    overlay.replaceChildren();
    const path = preview ? [...points, preview] : points;
    if (path.length > 1) {
      overlay.append(svgElement("polyline", {
        points: path.map(point => `${point.x * width},${point.y * height}`).join(" "),
        "vector-effect": "non-scaling-stroke"
      }));
    }
    for (const point of points) overlay.append(svgElement("circle", {
      cx: point.x * width, cy: point.y * height, "vector-effect": "non-scaling-stroke"
    }));
  }

  function renderDistanceTag() {
    tag.hidden = points.length < 2;
    if (tag.hidden) return null;

    let pixels = 0;
    const segments = points.slice(1).map((end, index) => {
      const start = points[index];
      const length = lengthInPixels(start, end);
      const offset = pixels;
      pixels += length;
      return { start, end, length, offset };
    });
    const halfway = pixels / 2;
    const { start, end, length, offset } = segments.find(segment => segment.offset + segment.length >= halfway);
    const fraction = length ? (halfway - offset) / length : 0;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    tag.style.left = `${(start.x + dx * fraction) * 100}%`;
    tag.style.top = `${(start.y + dy * fraction) * 100}%`;
    tag.classList.toggle("beside-line", Math.abs(dy) * height > Math.abs(dx) * width);

    const scale = config.calibration;
    const distance = scale ? pixels * scale.distance / scale.pixels : pixels;
    const label = `${numberFormat.format(distance)} ${scale?.unit || "px"}`;
    const travel = scale ? formatWalkingTime(distance * kilometersPerUnit[scale.unit]) : "";
    distanceLabel.textContent = label;
    travelLabel.textContent = travel ? `A piedi · ${travel}` : "";
    return { pixels, label, travel };
  }

  function renderMeasurement() {
    renderLine();
    const measurement = renderDistanceTag();
    const first = points[0];
    const last = points.at(-1);
    const direction = points.length > 2 ? "lungo il percorso" : "in linea d’aria";
    const scale = config.calibration;
    measureControl("close-measure").disabled = mode !== "measure";
    measureControl("calibrate").disabled = points.length !== 2 || !measurement?.pixels;
    measureControl("extend").hidden = !measurement;
    measureControl("scale").textContent = scale
      ? `Scala salvata: ${numberFormat.format(scale.distance)} ${scale.unit} su ${numberFormat.format(scale.pixels)} px della mappa.`
      : "Per impostare la scala, misura due punti e inserisci la loro distanza nota.";
    const endpoints = measurement && (first.name || last.name)
      ? `${first.name || "Punto A"} – ${last.name || "Punto B"}: `
      : "";
    measureControl("result").textContent = measurement
      ? endpoints + (scale
        ? `${measurement.label} ${direction}${measurement.travel ? ` · A piedi ${measurement.travel}` : ""}`
        : `${measurement.label} sulla mappa. Imposta la scala per ottenere la distanza reale.`)
      : mode === "measure" ? (first ? "Scegli il secondo punto." : "Scegli il primo punto.") : "";
  }

  function snapPoint(event) {
    const rect = map.getBoundingClientRect();
    const point = pointAt(event, rect);
    const keyboardClick = event.type === "click" && event.detail === 0;
    if (!config.snap) return keyboardClick ? null : point;
    const places = atlas?.markersVisible ? atlas.markers.filter(marker => marker.visible && positioned(marker)) : [];
    const portals = config.portalsVisible ? config.portals.filter(portal => portal.visible && positioned(portal)) : [];
    if (keyboardClick) {
      const pin = event.target.closest("[data-marker-id], [data-portal-id]");
      if (!pin) return null;
      return places.find(marker => marker.id === pin.dataset.markerId)
        || portals.find(portal => portal.id === pin.dataset.portalId) || null;
    }
    let best = point;
    let bestDistance = 16;
    for (const marker of [...places, ...portals]) {
      const distance = Math.hypot((marker.x - point.x) * rect.width, (marker.y - point.y) * rect.height);
      if (distance < bestDistance) {
        best = marker;
        bestDistance = distance;
      }
    }
    return best;
  }

  portalList.addEventListener("change", () => selectPortal(portalList.value));
  portalPanel.querySelector("[data-portals-visible]").addEventListener("change", event => {
    config.portalsVisible = event.target.checked;
    renderPortals();
    remember();
  });
  portalControl("add").addEventListener("click", () => {
    const id = `portal-${crypto.randomUUID?.() || Date.now()}`;
    config.portals.push({ id, name: "Nuovo portale", x: null, y: null, visible: true, showName: false });
    config.portalsVisible = portalPanel.querySelector("[data-portals-visible]").checked = true;
    renderPortalList();
    selectPortal(id);
    setMode("portal");
    renderPortals();
    portalControl("name").select();
    remember();
  });
  for (const [control, key] of [["name", "name"], ["visible", "visible"], ["label", "showName"]]) {
    portalControl(control).addEventListener("input", event => {
      selectedPortal()[key] = key === "name" ? event.target.value.trim() : event.target.checked;
      renderPortalList();
      renderPortals();
      remember();
    });
  }
  portalPosition.addEventListener("click", () => setMode(mode === "portal" ? "" : "portal"));
  portalControl("delete").addEventListener("click", () => {
    config.portals = config.portals.filter(portal => portal.id !== selectedId);
    selectPortal("");
    renderPortalList();
    renderPortals();
    remember();
  });

  measureControl("measure").addEventListener("click", () => setMode(mode === "measure" ? "" : "measure"));
  measureControl("close-measure").addEventListener("click", () => {
    setMode("");
    measureControl("measure").focus();
  });
  measureControl("snap").addEventListener("change", event => { config.snap = event.target.checked; remember(); });
  map.addEventListener("click", event => {
    if (!mode || event.button !== 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (mode === "portal") {
      if (event.detail === 0) return;
      Object.assign(selectedPortal(), pointAt(event));
      setMode("");
      renderPortals();
      remember();
      return;
    }
    const target = snapPoint(event);
    if (!target) return;
    if (points.length >= 2 && !event.ctrlKey) points = [];
    const { x, y, name } = target;
    const last = points.at(-1);
    if (last?.x === x && last.y === y) return;
    points.push({ x, y, name });
    renderMeasurement();
  }, true);
  map.addEventListener("pointermove", event => {
    if (mode === "measure" && points.length) {
      const preview = points.length === 1 || event.ctrlKey ? snapPoint(event) : null;
      renderLine(preview);
    }
  });
  map.addEventListener("pointerleave", () => renderLine());
  window.addEventListener("keyup", event => {
    if (event.key === "Control" && mode === "measure" && points.length > 1) renderLine();
  });
  map.closest("[role='tabpanel']").addEventListener("keydown", event => {
    if (mode && event.key === "Escape") setMode("");
  });
  measureControl("scale-form").addEventListener("submit", event => {
    event.preventDefault();
    if (points.length !== 2) return;
    const pixels = lengthInPixels(...points);
    const distance = measureControl("distance").valueAsNumber;
    if (pixels <= 0 || !Number.isFinite(distance) || distance <= 0) {
      tell("Scegli due punti distinti e inserisci una distanza maggiore di zero.");
      return;
    }
    config.calibration = { pixels, distance, unit: measureControl("unit").value };
    renderMeasurement();
    tell("Scala aggiornata.");
    remember();
  });

  const upload = measureControl("upload");
  measureControl("import").addEventListener("click", () => upload.click());
  upload.addEventListener("change", async () => {
    const file = upload.files[0];
    upload.value = "";
    if (!file) return;
    try {
      config = readConfig(JSON.parse((await file.text()).replace(/^\uFEFF/, "")));
      restoreControls();
      tell("Impostazioni importate.");
      remember();
    } catch (error) {
      tell(`Importazione non riuscita. ${error.message}`);
    }
  });
  measureControl("export").addEventListener("click", () => {
    download(new Blob([JSON.stringify(config, null, 2)], { type: "application/json" }), "letherel-mappa-privata.json");
  });

  function restoreControls() {
    portalPanel.querySelector("[data-portals-visible]").checked = config.portalsVisible;
    measureControl("snap").checked = config.snap;
    measureControl("unit").value = config.calibration?.unit || "km";
    measureControl("distance").value = config.calibration?.distance ?? "";
    points = [];
    renderPortalList();
    selectPortal("");
    renderPortals();
  }

  restoreControls();
  return {
    update(data) { atlas = data; },
    cancelInteraction() { if (mode) setMode(""); }
  };
}
