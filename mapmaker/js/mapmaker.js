(async () => {
  const $ = selector => document.querySelector(selector);
  const stage = $('#map-stage'), image = $('#map-image'), canvas = $('#paint-layer'), ctx = canvas.getContext('2d');
  const cartographyPanel = $('#cartography-panel');
  const { colorParts, drawRoughStroke, drawEraseStroke, viewportLayout } = window.LetherelMapmakerGeometry;
  const { presetStates, legacyPresetColors } = window.LETHEREL_MAPMAKER_PRESET;
  const { width: portalWidth, height: portalHeight, points: portalPoints } = window.LETHEREL_MAPMAKER_PORTALS;
  const { exportProject, parseProject, normalizeStateColors, normalizeLocations, restoreMissingAreaLabels } = window.LetherelMapmakerFiles;
  const { areaExportBounds, exportRegion } = window.LetherelMapmakerImageExport;
  const { symbols, createSymbol } = window.LetherelMapMarker;
  const paintCanvas = document.createElement('canvas'), paintCtx = paintCanvas.getContext('2d');
  const paintHistoryCanvas = document.createElement('canvas'), paintHistoryCtx = paintHistoryCanvas.getContext('2d');
  const eraseCanvas = document.createElement('canvas'), eraseCtx = eraseCanvas.getContext('2d');
  const basePaintCanvas = document.createElement('canvas'), basePaintCtx = basePaintCanvas.getContext('2d');
  const stateList = $('#state-list'), locationList = $('#location-list'), labelsLayer = $('#labels-layer');
  const STORAGE_KEY = 'letherel-mapmaker-v1';
  const STATE_OPACITY = .7;
  const STATE_LABEL_SCALE = .9;
  const palette = ['#e89092','#ab84db','#85d887','#d3b975','#83b7e8','#d68aca','#7acfc6','#dfa866','#98c8ec','#c39bd3'];
  const BASE_MAP_FILE = '../media/sito/regno/cartografia/territori-base.png';
  if (location.protocol === 'file:') {
    await Promise.all(['base', 'neutral'].map(layer => new Promise(resolve => {
      const script = document.createElement('script');
      script.src = `./assets/territori-${layer}-data.js`;
      script.onload = script.onerror = resolve;
      document.head.append(script);
    })));
  }
  const BASE_MAP = window.LETHEREL_BASE_MAP_DATA || BASE_MAP_FILE;
  const neutralImage = new Image();
  neutralImage.src = window.LETHEREL_NEUTRAL_MAP_DATA || '../media/sito/regno/cartografia/territori-neutral.png';

  async function isLegacyPreset(map) {
    if (map === window.LETHEREL_BASE_MAP_DATA) return Boolean(map);
    if (typeof map !== 'string' || map.length !== 1073626 || !map.startsWith('data:image/png;base64,') || !window.crypto?.subtle) return false;
    const bytes = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(map));
    const hash = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
    return hash === '687952da303c77909c21fb9c9fdf4b36a34cc84fa8fde7626a184056d49aaec9';
  }

  async function normalizeProject(project) {
    if (project.map === './assets/territori-base.png' || project.map === BASE_MAP_FILE || await isLegacyPreset(project.map)) {
      project.map = BASE_MAP;
    }
    normalizeStateColors(project, presetStates, legacyPresetColors);
  }
  function createPreset() {
    const width = 2340, height = 1312;
    return {
      map: BASE_MAP, mapName: 'Letherel · Stati e confini', width, height,
      states: presetStates.map(([key, name, color], index) => ({ id: `base-${key}`, name, color, baseColor: color, code: index + 1, showLabel: true })),
      strokes: [], labels: presetStates.map(([key, , , x, y, size, rotation, labelWidth, curve]) => ({ stateId: `base-${key}`, x: x * width, y: y * height, size, rotation, width: labelWidth, curve })),
      locations: [], locationsVisible: true, labelsVisible: true, portalsVisible: true
    };
  }
  let project = createPreset();
  let previewZoom = 1, previewPanX = 0, previewPanY = 0, panPointerId = null, panLastX = 0, panLastY = 0, spaceHeld = false, panMode = false;
  let expandedLocationId = null;
  let selectedId = project.states[0]?.id || null, selectedLocationId = null, tool = 'brush', drawing = false, activeStroke = null;
  const territories = window.LetherelMapmakerTerritories.createTerritoryEngine({
    getProject: () => project, presetStates, image, neutralImage, baseMap: BASE_MAP,
    paintCanvas, paintCtx, paintHistoryCtx, eraseCtx
  });

  function id() { return `state-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`; }
  function selectedState() { return project.states.find(state => state.id === selectedId); }
  function say(text) { $('#save-status').textContent = text; }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(project)); say('Salvato automaticamente'); }
    catch { say('Esporta il progetto per salvarne una copia'); }
  }
  function applyViewport() {
    if (!project.width || !project.height) return;
    const stageWidth = stage.clientWidth, stageHeight = stage.clientHeight;
    const { width, height, left, top, panX, panY } = viewportLayout({
      stageWidth, stageHeight, mapWidth: project.width, mapHeight: project.height,
      zoom: previewZoom, panX: previewPanX, panY: previewPanY
    });
    previewPanX = panX;
    previewPanY = panY;
    for (const layer of [image, canvas, labelsLayer]) {
      layer.style.width = `${width}px`; layer.style.height = `${height}px`;
      layer.style.left = `${left}px`; layer.style.top = `${top}px`;
    }
    $('#zoom-level').textContent = `${Math.round(previewZoom * 100)}%`;
  }
  function zoomPreview(factor, clientX, clientY) {
    if (!project.map) return;
    const next = Math.max(1, Math.min(8, previewZoom * factor));
    if (next === previewZoom) return;
    const rect = stage.getBoundingClientRect();
    const focusX = clientX - rect.left - stage.clientWidth / 2;
    const focusY = clientY - rect.top - stage.clientHeight / 2;
    const view = window.LetherelViewportGeometry.zoomAround(
      { x: previewPanX, y: previewPanY, scale: previewZoom }, next, { x: focusX, y: focusY });
    previewPanX = view.x;
    previewPanY = view.y;
    previewZoom = next;
    applyViewport();
  }
  function fitCanvas() {
    if (!project.width || !project.height) return;
    canvas.width = project.width; canvas.height = project.height;
    paintCanvas.width = project.width; paintCanvas.height = project.height;
    paintHistoryCanvas.width = project.width; paintHistoryCanvas.height = project.height;
    eraseCanvas.width = project.width; eraseCanvas.height = project.height;
    basePaintCanvas.width = project.width; basePaintCanvas.height = project.height;
    applyViewport();
    renderStrokes(); renderLabels();
  }
  function buildLandMask() {
    if (territories.buildLandMask()) {
      say('Mappa pronta');
      renderStrokes();
    }
  }
  function renderStrokes() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (territories.neutralMapLayer && territories.neutralMapLayer.width === canvas.width && territories.neutralMapLayer.height === canvas.height) ctx.drawImage(territories.neutralMapLayer, 0, 0);
    paintCtx.clearRect(0, 0, paintCanvas.width, paintCanvas.height);
    // Retain paint removed by later erasers, so blank land never becomes a false erased territory.
    paintHistoryCtx.clearRect(0, 0, paintHistoryCanvas.width, paintHistoryCanvas.height);
    eraseCtx.clearRect(0, 0, eraseCanvas.width, eraseCanvas.height);
    const needsPaintHistory = project.strokes.some(stroke => stroke.tool === 'erase');
    for (const stroke of project.strokes) {
      if (stroke.tool === 'erase') {
        paintCtx.globalCompositeOperation = 'destination-out'; drawEraseStroke(stroke, paintCtx);
        eraseCtx.globalCompositeOperation = 'source-over'; drawEraseStroke(stroke, eraseCtx);
      } else { paintCtx.globalCompositeOperation = 'source-over'; paintCtx.globalAlpha = 1; drawRoughStroke(stroke, paintCtx); if (needsPaintHistory) drawRoughStroke(stroke, paintHistoryCtx); }
    }
    paintCtx.globalAlpha = 1; paintCtx.globalCompositeOperation = 'source-over';
    if (territories.landMask && territories.landMask.width === canvas.width && territories.landMask.height === canvas.height) { paintCtx.globalCompositeOperation = 'destination-in'; paintCtx.drawImage(territories.landMask, 0, 0); paintCtx.globalCompositeOperation = 'source-over'; }
    if (territories.landMask && territories.landMask.width === canvas.width && territories.landMask.height === canvas.height) { eraseCtx.globalCompositeOperation = 'destination-in'; eraseCtx.drawImage(territories.landMask, 0, 0); eraseCtx.globalCompositeOperation = 'source-over'; }
    if (!drawing) territories.buildZoneBorder();
    if (territories.baseFillLayer && territories.baseFillLayer.width === canvas.width && territories.baseFillLayer.height === canvas.height) {
      basePaintCtx.clearRect(0, 0, basePaintCanvas.width, basePaintCanvas.height);
      basePaintCtx.globalCompositeOperation = 'source-over'; basePaintCtx.drawImage(territories.baseFillLayer, 0, 0);
      basePaintCtx.globalCompositeOperation = 'destination-out'; basePaintCtx.drawImage(eraseCanvas, 0, 0);
      basePaintCtx.drawImage(paintCanvas, 0, 0);
      basePaintCtx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = STATE_OPACITY; ctx.drawImage(basePaintCanvas, 0, 0); ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = STATE_OPACITY; ctx.drawImage(paintCanvas, 0, 0); ctx.globalAlpha = 1;
    if (territories.preservedEdgeLayer && territories.preservedEdgeLayer.width === canvas.width && territories.preservedEdgeLayer.height === canvas.height) ctx.drawImage(territories.preservedEdgeLayer, 0, 0);
    if (territories.zoneBorderLayer && territories.zoneBorderLayer.width === canvas.width && territories.zoneBorderLayer.height === canvas.height) ctx.drawImage(territories.zoneBorderLayer, 0, 0);
    $('#stroke-total').textContent = project.strokes.length;
  }
  function renderLabels() {
    labelsLayer.replaceChildren();
    labelsLayer.setAttribute('width', String(project.width));
    labelsLayer.setAttribute('height', String(project.height));
    labelsLayer.setAttribute('viewBox', `0 0 ${project.width} ${project.height}`);
    labelsLayer.setAttribute('preserveAspectRatio', 'none');
    renderPortals();
    for (const label of project.labelsVisible ? project.labels : []) {
      const state = project.states.find(item => item.id === label.stateId);
      if (!state || !state.showLabel) continue;
      const preset = state.id.startsWith('base-') && presetStates.find(([key]) => state.id === `base-${key}`);
      const usePresetStyle = Boolean(preset && label.width == null);
      const width = Math.min(label.width || preset?.[7] || 220, project.width * .4);
      const curve = label.curve ?? preset?.[8] ?? 0;
      const fontSize = (usePresetStyle ? preset[5] : label.size || preset?.[5] || 28) * STATE_LABEL_SCALE;
      const name = state.name || 'Stato';
      const fontFamily = '"Old English Text MT", "UnifrakturMaguntia", "Palatino Linotype", serif';
      ctx.save();
      ctx.font = `normal ${fontSize}px ${fontFamily}`;
      const naturalWidth = ctx.measureText(name).width + Math.max(0, name.length - 1) * .35;
      ctx.restore();
      const fittedSize = naturalWidth > width ? fontSize * width / naturalWidth : fontSize;
      const id = `label-path-${label.stateId.replace(/[^a-z0-9_-]/gi, '-')}`;
      const startX = label.x - width / 2, endX = label.x + width / 2, endY = label.y + curve / 2;
      const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.id = id; path.setAttribute('d', `M ${startX} ${endY} Q ${label.x} ${label.y - curve} ${endX} ${endY}`); defs.append(path);
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('font-family', fontFamily);
      text.setAttribute('font-size', String(fittedSize)); text.setAttribute('font-weight', 'normal');
      text.setAttribute('fill', '#26313a'); text.setAttribute('fill-opacity', '.86');
      text.setAttribute('stroke', '#f2f4ed'); text.setAttribute('stroke-opacity', '.56');
      text.setAttribute('stroke-width', '1.5'); text.setAttribute('stroke-linejoin', 'round'); text.setAttribute('paint-order', 'stroke');
      text.setAttribute('letter-spacing', '.35'); text.setAttribute('text-anchor', 'middle'); text.setAttribute('dominant-baseline', 'middle');
      const textPath = document.createElementNS('http://www.w3.org/2000/svg', 'textPath');
      textPath.setAttribute('href', `#${id}`); textPath.setAttribute('startOffset', '50%');
      textPath.textContent = name; text.append(textPath); labelsLayer.append(defs, text);
    }
    renderLocationMarkers();
  }
  function renderPortals() {
    if (!project.portalsVisible || !project.width || !project.height) return;
    const ns = 'http://www.w3.org/2000/svg';
    const layer = document.createElementNS(ns, 'g');
    layer.setAttribute('id', 'portals-layer');
    const scaleX = project.width / portalWidth, scaleY = project.height / portalHeight;
    const markerScale = Math.min(scaleX, scaleY);
    for (const [x, y] of portalPoints) {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', String(x * scaleX)); dot.setAttribute('cy', String(y * scaleY));
      dot.setAttribute('r', String(3.5 * markerScale));
      dot.setAttribute('fill', '#071bdc'); dot.setAttribute('stroke', '#fff');
      dot.setAttribute('stroke-width', String(1.7 * markerScale));
      layer.append(dot);
    }
    labelsLayer.append(layer);
  }
  function locationLabelLayout(location) {
    const radius = location.iconSize / 2;
    switch (location.labelPosition) {
      case 'top': return { x: 0, y: -radius - 8, anchor: 'middle', baseline: 'auto' };
      case 'right': return { x: radius + 8, y: 0, anchor: 'start', baseline: 'middle' };
      case 'left': return { x: -radius - 8, y: 0, anchor: 'end', baseline: 'middle' };
      default: return { x: 0, y: radius + location.labelSize + 2, anchor: 'middle', baseline: 'auto' };
    }
  }
  function hasBakedPortals() {
    if (project.map === BASE_MAP || !image.naturalWidth || !image.naturalHeight
      || Math.abs(image.naturalWidth / image.naturalHeight - portalWidth / portalHeight) > .02) return false;
    const probe = document.createElement('canvas'); probe.width = 11; probe.height = 11;
    const probeCtx = probe.getContext('2d', { willReadFrequently: true });
    let matches = 0;
    try {
      for (const index of [0, 20, 45, 70, 95, 120, 145, 170]) {
        const [x, y] = portalPoints[index];
        const px = Math.round(x * image.naturalWidth / portalWidth);
        const py = Math.round(y * image.naturalHeight / portalHeight);
        const radius = Math.max(3, Math.ceil(2 * image.naturalWidth / portalWidth));
        probeCtx.clearRect(0, 0, 11, 11);
        probeCtx.drawImage(image, px - radius, py - radius, radius * 2 + 1, radius * 2 + 1, 0, 0, 11, 11);
        const pixels = probeCtx.getImageData(0, 0, 11, 11).data;
        for (let offset = 0; offset < pixels.length; offset += 4) {
          const red = pixels[offset], green = pixels[offset + 1], blue = pixels[offset + 2];
          if (red < 85 && green < 90 && blue > 150 && blue > red + 90 && blue > green + 90) {
            matches++;
            break;
          }
        }
      }
    } catch { return false; } // A map from another origin may not allow pixel inspection.
    return matches >= 5;
  }
  function renderLocationMarkers() {
    if (!project.locationsVisible) return;
    const ns = 'http://www.w3.org/2000/svg';
    const layer = document.createElementNS(ns, 'g');
    layer.setAttribute('id', 'locations-layer');
    for (const location of project.locations) {
      if (!location.visible || !Number.isFinite(location.x) || !Number.isFinite(location.y)) continue;
      const marker = document.createElementNS(ns, 'g');
      marker.setAttribute('transform', `translate(${location.x} ${location.y})`);
      const icon = createSymbol(location.type);
      icon.setAttribute('transform', `scale(${location.iconSize / 44})`);
      marker.append(icon);
      if (location.name) {
        const name = document.createElementNS(ns, 'text');
        const layout = locationLabelLayout(location);
        name.setAttribute('x', String(layout.x + location.labelOffsetX));
        name.setAttribute('y', String(layout.y + location.labelOffsetY));
        name.setAttribute('text-anchor', layout.anchor); name.setAttribute('dominant-baseline', layout.baseline);
        name.setAttribute('font-family', '"Palatino Linotype", Georgia, serif');
        name.setAttribute('font-size', String(location.labelSize)); name.setAttribute('font-weight', 'normal');
        name.setAttribute('fill', '#26313a'); name.setAttribute('stroke', '#f2f4ed');
        name.setAttribute('stroke-width', String(Math.max(2, location.labelSize / 6))); name.setAttribute('stroke-linejoin', 'round');
        name.setAttribute('paint-order', 'stroke'); name.textContent = location.name;
        marker.append(name);
      }
      layer.append(marker);
    }
    labelsLayer.append(layer);
  }
  function renderStates() {
    stateList.replaceChildren();
    if (!project.states.length) { const empty = document.createElement('div'); empty.className = 'empty-states'; empty.textContent = 'Crea il primo Stato per iniziare a colorare.'; stateList.append(empty); }
    for (const state of project.states) {
      const card = document.createElement('div'); card.className = `state-card${state.id === selectedId ? ' selected' : ''}`; card.style.setProperty('--swatch', state.color); card.dataset.id = state.id;
      const swatch = document.createElement('span'); swatch.className = 'state-swatch';
      const main = document.createElement('div'); main.className = 'state-card-main';
      const name = document.createElement('input'); name.value = state.name; name.maxLength = 50; name.setAttribute('aria-label', 'Nome dello Stato'); name.addEventListener('focus', () => select(state.id)); name.addEventListener('input', () => { state.name = name.value; renderLabels(); save(); });
      const meta = document.createElement('div'); meta.className = 'state-meta';
      const count = project.strokes.filter(stroke => stroke.stateId === state.id && stroke.tool !== 'erase').length;
      const amount = document.createElement('span'); amount.textContent = `${count} penn.`;
      const color = document.createElement('input'); color.type = 'color'; color.className = 'state-color'; color.value = state.color; color.title = 'Cambia colore'; color.setAttribute('aria-label', `Colore di ${state.name}`); color.addEventListener('click', event => event.stopPropagation()); color.addEventListener('input', () => { state.color = color.value; project.strokes.filter(stroke => stroke.stateId === state.id && stroke.tool !== 'erase').forEach(stroke => { stroke.color = state.color; }); card.style.setProperty('--swatch', state.color); territories.buildEditableBaseLayers(); renderStrokes(); save(); });
      const label = document.createElement('label'); label.className = 'show-label'; const check = document.createElement('input'); check.type = 'checkbox'; check.checked = state.showLabel; check.addEventListener('change', () => { state.showLabel = check.checked; renderLabels(); save(); }); label.append(check, document.createTextNode('Etichetta'));
      meta.append(amount, color, label); main.append(name, meta);
      const del = document.createElement('button'); del.type = 'button'; del.className = 'state-delete'; del.textContent = '×'; del.title = 'Elimina Stato'; del.setAttribute('aria-label', `Elimina ${state.name}`); del.addEventListener('click', event => { event.stopPropagation(); if (!confirm(`Eliminare “${state.name}” e le sue pennellate?`)) return; project.states = project.states.filter(item => item.id !== state.id); project.strokes = project.strokes.filter(stroke => stroke.tool === 'erase' || stroke.stateId !== state.id); project.labels = project.labels.filter(item => item.stateId !== state.id); if (selectedId === state.id) selectedId = project.states[0]?.id || null; renderAll(); save(); });
      card.append(swatch, main, del); card.addEventListener('click', event => { if (!event.target.closest('input,button,label')) select(state.id); }); stateList.append(card);
    }
    $('#state-total').textContent = project.states.length;
  }
  function locationSizeControl(location, key, title, min, max) {
    const label = document.createElement('label'); label.className = 'location-size-control';
    const heading = document.createElement('span'); heading.className = 'location-size-heading';
    const caption = document.createElement('span'); caption.textContent = title;
    const value = document.createElement('output'); value.textContent = `${location[key]} px`;
    heading.append(caption, value);
    const slider = document.createElement('input'); slider.type = 'range';
    slider.min = String(min); slider.max = String(max); slider.value = String(location[key]);
    slider.setAttribute('aria-label', `${title} di ${location.name || 'luogo'}`);
    slider.addEventListener('input', () => {
      location[key] = Number(slider.value); value.textContent = `${slider.value} px`;
      renderLabels(); save();
    });
    label.append(heading, slider);
    return label;
  }
  function locationOffsetControl(location, key, title) {
    const label = document.createElement('label'); label.className = 'location-size-control';
    const heading = document.createElement('span'); heading.className = 'location-size-heading';
    const value = document.createElement('output'); value.textContent = `${Math.round(location[key])} px`;
    heading.append(document.createTextNode(title), value);
    const slider = document.createElement('input'); slider.type = 'range'; slider.min = '-400'; slider.max = '400'; slider.value = String(location[key]);
    slider.setAttribute('aria-label', `${title} di ${location.name || 'luogo'}`);
    slider.addEventListener('input', () => {
      location[key] = Number(slider.value); value.textContent = `${slider.value} px`;
      renderLabels(); save();
    });
    label.append(heading, slider);
    return label;
  }
  function renderLocationList() {
    locationList.replaceChildren();
    $('#show-locations').checked = project.locationsVisible;
    if (!project.locations.some(location => location.id === expandedLocationId)) expandedLocationId = null;
    if (!project.locations.length) {
      const empty = document.createElement('div'); empty.className = 'empty-states';
      empty.textContent = 'Nessun luogo. Premi + per aggiungerne uno.'; locationList.append(empty);
    }
    for (const location of project.locations) {
      const card = document.createElement('div');
      card.className = `location-card${location.id === expandedLocationId ? ' selected' : ''}${location.visible ? '' : ' is-hidden'}`;
      const summaryRow = document.createElement('div'); summaryRow.className = 'location-summary-row';
      const summary = document.createElement('button'); summary.type = 'button'; summary.className = 'location-summary';
      summary.setAttribute('aria-expanded', String(location.id === expandedLocationId));
      const summaryName = document.createElement('span'); summaryName.className = 'location-summary-name';
      summaryName.textContent = location.name || 'Luogo senza nome';
      const summaryType = document.createElement('span'); summaryType.className = 'location-summary-type';
      const locationType = Object.hasOwn(symbols, location.type) ? location.type : 'city';
      summaryType.textContent = symbols[locationType].label;
      const arrow = document.createElement('span'); arrow.className = 'location-summary-arrow'; arrow.setAttribute('aria-hidden', 'true'); arrow.textContent = '⌄';
      summary.append(summaryName, summaryType, arrow);
      const eye = document.createElement('button'); eye.type = 'button'; eye.className = 'location-eye';
      eye.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/><path class="eye-slash" d="M3 3 21 21"/></svg>';
      const updateEye = () => {
        const action = location.visible ? 'Nascondi' : 'Mostra';
        eye.classList.toggle('is-off', !location.visible);
        card.classList.toggle('is-hidden', !location.visible);
        eye.setAttribute('aria-label', `${action} ${location.name || 'luogo'}`);
        eye.setAttribute('aria-pressed', String(location.visible));
        eye.title = `${action} ${location.name || 'luogo'}`;
      };
      updateEye();
      eye.addEventListener('click', () => { location.visible = !location.visible; updateEye(); renderLabels(); save(); });
      summary.addEventListener('click', () => {
        expandedLocationId = expandedLocationId === location.id ? null : location.id;
        if (expandedLocationId) selectedLocationId = location.id;
        renderLocationList();
      });
      summaryRow.append(summary, eye); card.append(summaryRow);
      if (location.id !== expandedLocationId) { locationList.append(card); continue; }
      const details = document.createElement('div'); details.className = 'location-details';
      const top = document.createElement('div'); top.className = 'location-card-top';
      const name = document.createElement('input'); name.className = 'location-name'; name.type = 'text'; name.maxLength = 50;
      name.placeholder = 'Etichetta (facoltativa)'; name.value = location.name;
      name.setAttribute('aria-label', 'Etichetta del luogo');
      name.addEventListener('input', () => { location.name = name.value; summaryName.textContent = name.value || 'Luogo senza nome'; updateEye(); renderLabels(); save(); });
      const kind = document.createElement('select'); kind.className = 'location-kind'; kind.setAttribute('aria-label', `Simbolo di ${location.name || 'luogo'}`);
      for (const [value, { label }] of Object.entries(symbols)) {
        kind.add(new Option(label, value));
      }
      kind.value = locationType;
      kind.addEventListener('change', () => { location.type = kind.value; summaryType.textContent = kind.selectedOptions[0].textContent; renderLabels(); save(); });
      top.append(name, kind);
      const sizes = document.createElement('div'); sizes.className = 'location-sizes';
      sizes.append(
        locationSizeControl(location, 'iconSize', 'Dimensione simbolo', 16, 120),
        locationSizeControl(location, 'labelSize', 'Dimensione etichetta', 10, 80)
      );
      const placement = document.createElement('label'); placement.className = 'location-placement'; placement.textContent = 'Etichetta rispetto al simbolo';
      const position = document.createElement('select'); position.className = 'location-position';
      position.setAttribute('aria-label', `Posizione dell'etichetta di ${location.name || 'luogo'}`);
      for (const [value, title] of [['top', 'Sopra'], ['bottom', 'Sotto'], ['right', 'Destra'], ['left', 'Sinistra']]) {
        const option = document.createElement('option'); option.value = value; option.textContent = title; position.append(option);
      }
      position.value = location.labelPosition;
      position.addEventListener('change', () => { location.labelPosition = position.value; renderLabels(); save(); });
      placement.append(position);
      const offsets = document.createElement('div'); offsets.className = 'location-offsets';
      offsets.append(locationOffsetControl(location, 'labelOffsetX', 'Spostamento orizzontale'), locationOffsetControl(location, 'labelOffsetY', 'Spostamento verticale'));
      const labelActions = document.createElement('div'); labelActions.className = 'location-label-actions';
      const moveLabel = document.createElement('button'); moveLabel.type = 'button'; moveLabel.className = `location-place location-label-move${tool === 'location-label' && selectedLocationId === location.id ? ' active' : ''}`;
      moveLabel.textContent = 'Sposta etichetta sulla mappa'; moveLabel.disabled = !Number.isFinite(location.x);
      moveLabel.addEventListener('click', () => { selectedLocationId = location.id; project.locationsVisible = true; setTool('location-label'); renderLocationList(); renderLabels(); save(); });
      const resetOffset = document.createElement('button'); resetOffset.type = 'button'; resetOffset.className = 'text-button'; resetOffset.textContent = 'Azzera spostamento';
      resetOffset.addEventListener('click', () => { location.labelOffsetX = 0; location.labelOffsetY = 0; renderLocationList(); renderLabels(); save(); });
      labelActions.append(moveLabel, resetOffset);
      const bottom = document.createElement('div'); bottom.className = 'location-card-bottom';
      const place = document.createElement('button'); place.type = 'button'; place.className = 'location-place';
      place.textContent = Number.isFinite(location.x) ? 'Sposta' : 'Posiziona';
      place.addEventListener('click', () => { selectedLocationId = location.id; project.locationsVisible = true; setTool('location'); renderLocationList(); renderLabels(); save(); });
      const status = document.createElement('span'); status.className = 'location-status';
      status.textContent = Number.isFinite(location.x) ? 'Sulla mappa' : 'Da posizionare';
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'location-delete';
      remove.textContent = 'Elimina'; remove.setAttribute('aria-label', `Elimina ${location.name || 'luogo'}`);
      remove.addEventListener('click', () => {
        project.locations = project.locations.filter(item => item.id !== location.id);
        if (selectedLocationId === location.id) { selectedLocationId = null; if (tool === 'location' || tool === 'location-label') setTool('brush'); }
        if (expandedLocationId === location.id) expandedLocationId = null;
        renderLocationList(); renderLabels(); save();
      });
      bottom.append(place, status, remove);
      details.append(top, sizes, placement, offsets, labelActions, bottom);
      card.append(details); locationList.append(card);
    }
  }
  function select(stateId) { selectedId = stateId; renderStates(); }
  function renderAll() {
    normalizeLocations(project);
    if (restoreMissingAreaLabels(project, BASE_MAP, window.LETHEREL_MAPMAKER_BASE_LABELS)) save();
    $('#show-all-labels').checked = project.labelsVisible;
    $('#show-portals').checked = project.portalsVisible;
    if ((tool === 'location' || tool === 'location-label') && !project.locations.some(item => item.id === selectedLocationId)) { selectedLocationId = null; setTool('brush'); }
    if (territories.baseOwnerPixels) territories.buildEditableBaseLayers();
    renderStates(); renderLocationList(); renderStrokes(); renderLabels();
    const hasMap = Boolean(project.map);
    stage.classList.toggle('has-map', hasMap); image.hidden = !hasMap;
    if (hasMap) {
      if (image.dataset.source !== project.map) { previewZoom = 1; previewPanX = 0; previewPanY = 0; image.dataset.source = project.map; territories.clearOwnership(); image.src = project.map; territories.reset(); say('Calcolo confini…'); }
    } else { image.removeAttribute('src'); image.dataset.source = ''; previewZoom = 1; previewPanX = 0; previewPanY = 0; $('#zoom-level').textContent = '100%'; territories.reset(); }
    $('#canvas-label').textContent = project.mapName || 'Nessuna mappa caricata';
    $('#map-dimensions').textContent = hasMap ? `${project.width} × ${project.height} px` : 'In attesa di una mappa';
    if (hasMap) { fitCanvas(); if (image.complete && (!territories.landMask || territories.landMask.width !== project.width || territories.landMask.height !== project.height)) { territories.reset(); say('Calcolo confini…'); buildLandMask(); } }
  }
  function addState(name = '', color) {
    const state = { id: id(), name: name || `Nuovo Stato ${project.states.length + 1}`, color: color || palette[project.states.length % palette.length], baseColor: null, code: Math.max(presetStates.length, ...project.states.map(item => item.code || 0)) + 1, showLabel: true };
    project.states.push(state); selectedId = state.id; renderStates(); save();
    if (!name) { const input = stateList.querySelector(`[data-id="${CSS.escape(state.id)}"] input`); input?.focus(); input?.select(); }
  }
  function addLocation() {
    const location = { id: id(), type: 'city', name: 'Nuova città', x: null, y: null, visible: true, iconSize: 44, labelSize: 24, labelPosition: 'bottom', labelOffsetX: 0, labelOffsetY: 0 };
    project.locations.push(location); selectedLocationId = location.id; expandedLocationId = location.id;
    project.locationsVisible = true; setTool('location'); renderLocationList(); renderLabels(); save();
    locationList.querySelector('.location-card:last-child .location-name')?.select();
  }
  function pos(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: Math.max(0, Math.min(project.width, (event.clientX - rect.left) * project.width / rect.width)), y: Math.max(0, Math.min(project.height, (event.clientY - rect.top) * project.height / rect.height)) };
  }
  function setTool(next) {
    tool = next; document.querySelectorAll('[data-tool]').forEach(button => button.classList.toggle('active', button.dataset.tool === tool));
    $('#tool-hint').textContent = tool === 'location' ? 'Clicca sulla mappa per posizionare o spostare il luogo selezionato.' : tool === 'location-label' ? 'Clicca sulla mappa per spostare solo l’etichetta del luogo selezionato.' : tool === 'label' ? 'Clicca sulla mappa per posizionare l’etichetta dello Stato selezionato.' : tool === 'erase' ? 'Cancella qualsiasi territorio, anche quello del preset: la gomma si ferma fuori dalla terra.' : 'Dipingi lo Stato selezionato: il tratto si ferma al bordo e riprende quando rientri.';
    canvas.style.cursor = tool === 'label' || tool === 'location' || tool === 'location-label' ? 'copy' : tool === 'erase' ? 'cell' : 'crosshair';
  }
  function exportImage() {
    if (!project.map) { alert('Carica prima la mappa di base.'); return; }
    const exportScale = project.width * project.height <= 8e6 ? 2 : 1;
    exportRegion({ image, canvas, labelsLayer }, { x: 0, y: 0, width: project.width, height: project.height }, exportScale, 'letherel-mappa.png');
  }
  function areaExportChoice() {
    const state = project.states.find(item => item.id === $('#export-area-select').value);
    const bounds = areaExportBounds(project, territories.currentOwnerPixels, state, Number($('#export-margin').value));
    if (!bounds) return null;
    const requestedScale = Number($('#export-zoom').value);
    // Limit memory use for very large territories while keeping the chosen zoom when possible.
    const scale = Math.min(requestedScale, Math.max(1, Math.floor(Math.sqrt(18e6 / (bounds.width * bounds.height)))));
    return { state, bounds, scale, requestedScale };
  }
  function updateAreaExportSummary() {
    $('#export-margin-value').textContent = `${$('#export-margin').value}%`;
    const choice = areaExportChoice();
    $('#confirm-advanced-export').disabled = !choice;
    $('#advanced-export-summary').textContent = !territories.currentOwnerPixels ? 'Attendi il calcolo dei territori prima di esportare.'
      : !choice ? 'L’area selezionata non contiene territori visibili.'
        : `Ritaglio ${choice.bounds.width} × ${choice.bounds.height} px · PNG ${choice.bounds.width * choice.scale} × ${choice.bounds.height * choice.scale} px · zoom ${choice.scale}×${choice.scale < choice.requestedScale ? ' (limitato per le dimensioni del file)' : ''}.`;
  }
  $('#add-state').addEventListener('click', () => { $('#state-name').value = ''; $('#state-dialog').showModal(); $('#state-name').focus(); });
  $('#state-form').addEventListener('submit', event => { if (event.submitter?.value === 'cancel') return; event.preventDefault(); const name = $('#state-name').value.trim(); if (!name) return; addState(name, $('#state-color').value); $('#state-dialog').close(); });
  $('#add-location').addEventListener('click', addLocation);
  $('#show-locations').addEventListener('change', event => { project.locationsVisible = event.target.checked; renderLabels(); save(); });
  $('#show-all-labels').addEventListener('change', event => { project.labelsVisible = event.target.checked; renderLabels(); save(); });
  $('#show-portals').addEventListener('change', event => { project.portalsVisible = event.target.checked; renderLabels(); save(); });
  document.querySelectorAll('[data-tool]').forEach(button => button.addEventListener('click', () => setTool(button.dataset.tool)));
  $('#brush-size').addEventListener('input', event => { $('#brush-value').textContent = `${event.target.value} px`; });
  $('#roughness').addEventListener('input', event => { $('#roughness-value').textContent = `${event.target.value}%`; });
  canvas.addEventListener('pointerdown', event => {
    if (!project.map || event.button !== 0 || spaceHeld || panMode) return;
    if (tool === 'location-label') {
      const location = project.locations.find(item => item.id === selectedLocationId);
      if (!location || !Number.isFinite(location.x) || !Number.isFinite(location.y)) { say('Posiziona prima il luogo sulla mappa'); return; }
      const point = pos(event), layout = locationLabelLayout(location);
      location.labelOffsetX = Math.max(-400, Math.min(400, Math.round(point.x - location.x - layout.x)));
      location.labelOffsetY = Math.max(-400, Math.min(400, Math.round(point.y - location.y - layout.y)));
      renderLocationList(); renderLabels(); save(); return;
    }
    if (tool === 'location') {
      const location = project.locations.find(item => item.id === selectedLocationId);
      if (!location) { say('Seleziona un luogo da posizionare'); return; }
      const point = pos(event); location.x = point.x; location.y = point.y;
      renderLocationList(); renderLabels(); save(); return;
    }
    if (tool === 'label') { const state = selectedState(); if (!state) { alert('Crea o seleziona uno Stato prima di aggiungere un’etichetta.'); return; } const point = pos(event); const label = project.labels.find(item => item.stateId === state.id); if (label) { label.x = point.x; label.y = point.y; } else project.labels.push({ stateId: state.id, ...point }); renderLabels(); save(); return; }
    if (tool === 'brush' && !selectedState()) { alert('Crea o seleziona uno Stato prima di dipingere.'); return; }
    const point = pos(event);
    if (!territories.isLand(point)) { if (!territories.landPixels) say('Attendi il calcolo dei confini della mappa'); return; }
    drawing = true; canvas.setPointerCapture(event.pointerId); activeStroke = { stateId: tool === 'erase' ? null : selectedId, tool: tool === 'erase' ? 'erase' : 'brush', color: selectedState()?.color || '#000', size: Number($('#brush-size').value), roughness: Number($('#roughness').value) / 100, seed: Math.floor(Math.random() * 2147483647), segments: [[point]], outside: false }; project.strokes.push(activeStroke); renderStrokes();
  });
  canvas.addEventListener('pointermove', event => {
    if (!drawing || !activeStroke) return;
    const from = activeStroke.segments.at(-1).at(-1), to = pos(event);
    const distance = Math.hypot(to.x - from.x, to.y - from.y), steps = Math.max(1, Math.ceil(distance / 3));
    for (let step = 1; step <= steps; step++) {
      const point = { x: from.x + (to.x - from.x) * step / steps, y: from.y + (to.y - from.y) * step / steps };
      if (territories.isLand(point)) {
        if (activeStroke.outside) { activeStroke.segments.push([point]); activeStroke.outside = false; }
        else activeStroke.segments.at(-1).push(point);
      } else activeStroke.outside = true;
    }
    renderStrokes();
  });
  const finishStroke = () => { if (!drawing) return; drawing = false; activeStroke = null; renderStrokes(); renderStates(); save(); };
  canvas.addEventListener('pointerup', finishStroke); canvas.addEventListener('pointercancel', finishStroke);
  $('#undo').addEventListener('click', () => { if (!project.strokes.length) return; project.strokes.pop(); renderStates(); renderStrokes(); save(); });
  $('#clear-state').addEventListener('click', () => { if (!selectedId) { alert('Seleziona uno Stato.'); return; } const name = selectedState().name; if (!confirm(`Cancellare tutte le pennellate di “${name}”?`)) return; project.strokes = project.strokes.filter(stroke => stroke.tool === 'erase' || stroke.stateId !== selectedId); renderStates(); renderStrokes(); save(); });
  $('#map-upload').addEventListener('change', event => { const file = event.target.files?.[0]; if (!file) return; if ((project.strokes.length || project.labels.length || project.locations.length) && !confirm('Caricare una nuova immagine e cancellare pennellate, etichette e luoghi?')) { event.target.value = ''; return; } const reader = new FileReader(); reader.onload = () => { const probe = new Image(); probe.onload = () => { project.map = reader.result; project.mapName = file.name; project.width = probe.naturalWidth; project.height = probe.naturalHeight; project.strokes = []; project.labels = []; project.locations = []; selectedLocationId = null; renderAll(); save(); }; probe.src = reader.result; }; reader.readAsDataURL(file); event.target.value = ''; });
  $('#remove-map').addEventListener('click', () => { if (!project.map || !confirm('Rimuovere la mappa di base e azzerare pennellate, etichette e luoghi? Gli Stati resteranno nel progetto.')) return; project.map = ''; project.mapName = ''; project.width = 0; project.height = 0; project.strokes = []; project.labels = []; project.locations = []; selectedLocationId = null; renderAll(); save(); });
  $('#reset-project').addEventListener('click', () => { if (!confirm('Ripristinare il preset originale di Letherel? Le modifiche correnti verranno cancellate.')) return; project = createPreset(); selectedId = project.states[0]?.id || null; renderAll(); save(); });
  $('#save-project').addEventListener('click', () => exportProject(project)); $('#export-image').addEventListener('click', exportImage);
  $('#advanced-export').addEventListener('click', () => {
    if (!project.map) { alert('Carica prima la mappa di base.'); return; }
    const select = $('#export-area-select');
    select.replaceChildren();
    for (const state of project.states) {
      const option = document.createElement('option'); option.value = state.id; option.textContent = state.name;
      select.append(option);
    }
    if (selectedId && project.states.some(state => state.id === selectedId)) select.value = selectedId;
    updateAreaExportSummary();
    $('#advanced-export-dialog').showModal();
  });
  for (const id of ['export-area-select', 'export-zoom', 'export-margin']) {
    $(`#${id}`).addEventListener('input', updateAreaExportSummary);
  }
  $('#cancel-advanced-export').addEventListener('click', () => $('#advanced-export-dialog').close());
  $('#confirm-advanced-export').addEventListener('click', () => {
    const choice = areaExportChoice();
    if (!choice) { updateAreaExportSummary(); return; }
    const slug = choice.state.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'area';
    $('#advanced-export-dialog').close();
    exportRegion({ image, canvas, labelsLayer }, choice.bounds, choice.scale, `letherel-${slug}-${choice.scale}x.png`);
  });
  function zoomFromCenter(factor) {
    const rect = stage.getBoundingClientRect();
    zoomPreview(factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }
  $('#zoom-in').addEventListener('click', () => zoomFromCenter(1.25));
  $('#zoom-out').addEventListener('click', () => zoomFromCenter(1 / 1.25));
  $('#zoom-reset').addEventListener('click', () => { previewZoom = 1; previewPanX = 0; previewPanY = 0; applyViewport(); });
  $('#zoom-pan').addEventListener('click', () => {
    panMode = !panMode;
    $('#zoom-pan').classList.toggle('active', panMode);
    $('#zoom-pan').setAttribute('aria-pressed', String(panMode));
    stage.classList.toggle('panning-ready', panMode || spaceHeld);
  });
  stage.addEventListener('wheel', event => {
    if (!project.map) return;
    event.preventDefault();
    zoomPreview(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX, event.clientY);
  }, { passive: false });
  stage.addEventListener('pointerdown', event => {
    if (!project.map || !(event.button === 1 || ((spaceHeld || panMode) && event.button === 0))) return;
    event.preventDefault();
    panPointerId = event.pointerId; panLastX = event.clientX; panLastY = event.clientY;
    stage.classList.add('panning'); stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', event => {
    if (panPointerId !== event.pointerId) return;
    previewPanX += event.clientX - panLastX; previewPanY += event.clientY - panLastY;
    panLastX = event.clientX; panLastY = event.clientY;
    applyViewport();
  });
  const finishPan = event => {
    if (panPointerId !== event.pointerId) return;
    panPointerId = null; stage.classList.remove('panning');
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
  };
  stage.addEventListener('pointerup', finishPan);
  stage.addEventListener('pointercancel', finishPan);
  stage.addEventListener('lostpointercapture', finishPan);
  window.addEventListener('keydown', event => {
    if (cartographyPanel.hidden || event.code !== 'Space' || event.target.closest?.('input,select,textarea,button,[contenteditable]')) return;
    event.preventDefault(); spaceHeld = true; stage.classList.add('panning-ready');
  });
  window.addEventListener('keyup', event => {
    if (event.code !== 'Space') return;
    spaceHeld = false; stage.classList.toggle('panning-ready', panMode);
  });
  window.addEventListener('blur', () => { spaceHeld = false; stage.classList.toggle('panning-ready', panMode); });
  $('#open-project').addEventListener('click', () => $('#project-upload').click());
  $('#project-upload').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    try {
      const next = parseProject(await file.text());
      await normalizeProject(next);
      project = next;
      selectedId = project.states[0]?.id || null;
      renderAll();
      save();
    } catch { alert('Il file non è un progetto World Mapmaker valido.'); }
  });
  window.addEventListener('resize', fitCanvas);
  document.addEventListener('mapmaker:cartographyshown', applyViewport);
  image.addEventListener('load', () => {
    // Older projects can have the blue dots baked into their uploaded image.
    // Restore the clean image embedded in Base-Map.json; keep their edits and layer settings.
    if (hasBakedPortals()) {
      if (project.width > 0 && project.height > 0 && (project.width !== 2340 || project.height !== 1312)) {
        const scaleX = 2340 / project.width, scaleY = 1312 / project.height;
        const scale = Math.min(scaleX, scaleY);
        for (const stroke of project.strokes) {
          if (Number.isFinite(stroke.size)) stroke.size *= scale;
          for (const segment of stroke.segments || []) for (const point of segment) {
            point.x *= scaleX; point.y *= scaleY;
          }
        }
        for (const label of project.labels) {
          label.x *= scaleX; label.y *= scaleY;
          if (Number.isFinite(label.size)) label.size *= scale;
          if (Number.isFinite(label.width)) label.width *= scaleX;
          if (Number.isFinite(label.curve)) label.curve *= scaleY;
        }
        for (const location of project.locations || []) {
          if (Number.isFinite(location.x)) location.x *= scaleX;
          if (Number.isFinite(location.y)) location.y *= scaleY;
          if (Number.isFinite(location.iconSize)) location.iconSize *= scale;
          if (Number.isFinite(location.labelSize)) location.labelSize *= scale;
          if (Number.isFinite(location.labelOffsetX)) location.labelOffsetX *= scaleX;
          if (Number.isFinite(location.labelOffsetY)) location.labelOffsetY *= scaleY;
        }
        project.width = 2340; project.height = 1312;
      }
      project.map = BASE_MAP;
      territories.clearOwnership();
      project.mapName = 'Letherel · Stati e confini';
      restoreMissingAreaLabels(project, BASE_MAP, window.LETHEREL_MAPMAKER_BASE_LABELS);
      $('#canvas-label').textContent = project.mapName;
      $('#map-dimensions').textContent = `${project.width} × ${project.height} px`;
      image.dataset.source = BASE_MAP;
      image.src = BASE_MAP;
      save();
      return;
    }
    territories.reset();
    say('Calcolo confini…'); buildLandMask(); fitCanvas();
  });
  neutralImage.addEventListener('load', () => { if (territories.baseOwnerPixels && project.map === BASE_MAP) { territories.buildEditableBaseLayers(); renderStrokes(); } });
  window.addEventListener('keydown', event => { if (!cartographyPanel.hidden && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); $('#undo').click(); } });
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved?.states && saved?.strokes && saved?.labels && (saved.states.length > 0 || saved.map)) {
      await normalizeProject(saved);
      project = saved;
      selectedId = project.states[0]?.id || null;
    }
  } catch { /* archivio locale non leggibile: usa il preset base */ }
  renderAll();
})();
