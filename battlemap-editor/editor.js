import { connectCatalog, showVariants } from "./catalog.js?v=workspace";
import { artworkCache, drawMap, mapArtIds } from "./render.js";
import {
  chooseVariant, contains, drawingScale, DRAW_SCALES, LAYERS, layerOrder,
  newProject, parseProject, resizeBounds, tilesBetween,
} from "./project.js";
import {
  cellKey, clipRectangle, finishSelectionDrag, floodTiles, indexCells, objectAt, objectBounds, rectangleTiles,
  rotateObjects, shiftObjects, startSelectionDrag, tileRectangle, unitCell, visibleLayerOrder, visualBounds,
} from "./map-tools.js";
import { createStamp, readStamps, writeStamps } from "./stamps.js";
import { supportsLinearJoins } from "./joins.js";
import { DEFAULT_LIGHT, DETAILS, LIGHT_RADIUS, detailAsset, roundTilePoint } from "./scene-data.js";
import { detailStroke, traceDetails, trackStroke, traceTrack, finishTrack } from "./detail-brush.js";
import { drawLightMarkers } from "./scene-effects.js";
import { angleOf, centerOf, fitsMap, freePose, hitObject, poseAt, randomSeed, scatterAt, strokePoints, toFree } from "./placement.js";
import { EXPORT_GRIDS, exportScene } from "./export-presets.js";
import { createProjectHistory } from "./project-history.js";
import { connectWorkspace } from "./workspace.js";

const get = id => document.getElementById(id);
const canvas = get("battlemap");
const viewport = get("viewport");
const handles = get("resize-handles");
const ctx = canvas.getContext("2d");
const workspace = connectWorkspace();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const HISTORY_LIMIT = 70;
const SCALE_100 = 48;
const MIN_SCALE = .8;
const MAX_SCALE = 240;

let project = newProject();
let savedProject = project;
let projectName = "battlemap";
const projectHistory = createProjectHistory(HISTORY_LIMIT);
let activeLayer = "middle";
let tool = "place";
let family;
let baseline;
let turn = 0;
let variants = new Map();
let catalog;
let drawing = false;
let spaceHeld = false;
let pointerTile = null;
let pointerWorld = null;
let polygon = [];
let gesture = null;
let layerSignature;
let draggingGrid = false;
let selection = [];
let stamps = readStamps();
let activeStamp = null;
let activeLight = -1;
const view = { x: 0, y: 0, scale: SCALE_100 };
const artwork = artworkCache(scheduleDraw);
const localInput = get("project-file");
const gridFields = { width: get("grid-width"), style: get("grid-style"), color: get("grid-color"), opacity: get("grid-opacity") };
const shadowOpacity = get("shadow-opacity");
const widthField = get("asset-width");
const heightField = get("asset-height");
const assetScale = get("asset-scale");
const selectionScale = get("selection-scale");
const vary = get("vary");
const chanceField = get("variation-chance");
const stampSelect = get("stamps");
const allLayers = get("select-all-layers");
const lightFields = { color: get("light-color"), radius: get("light-radius"), intensity: get("light-intensity") };
const depthFields = Object.fromEntries(["enabled", "direction", "length", "strength", "ambient", "contact", "occlusion"]
  .map(key => [key, get(`depth-${key}`)]));
const waterFields = Object.fromEntries(["enabled", "immersion", "ripples", "clarity", "flow"].map(key => [key, get(`water-${key}`)]));
const freePlacement = get("free-placement");
const exportFields = { color: get("export-color"), opacity: get("export-opacity"), width: get("export-width") };

function status(message, error = false) {
  const field = get("status");
  field.textContent = message;
  field.dataset.error = error;
}

function integerField(field) {
  const value = Number.isFinite(field.valueAsNumber) ? field.valueAsNumber : Number(field.min);
  return clamp(Math.round(value), Number(field.min), Number(field.max));
}
function numberField(field) {
  const value = Number.isFinite(field.valueAsNumber) ? field.valueAsNumber : Number(field.min);
  return clamp(value, Number(field.min), Number(field.max));
}

function scheduleDraw() {
  if (drawing) return;
  drawing = true;
  requestAnimationFrame(() => {
    drawing = false;
    draw();
  });
}

function draw() {
  const w = viewport.clientWidth;
  const h = viewport.clientHeight;
  if (!w || !h) return;
  const ratio = window.devicePixelRatio || 1;
  const physicalW = Math.round(w * ratio);
  const physicalH = Math.round(h * ratio);
  if (canvas.width !== physicalW || canvas.height !== physicalH) {
    canvas.width = physicalW;
    canvas.height = physicalH;
  }
  ctx.resetTransform();
  ctx.clearRect(0, 0, physicalW, physicalH);
  const bounds = gesture?.bounds || project.bounds;
  const stroke = gesture?.stroke;
  let objects = stroke?.startProject === project ? stroke.objects
    : gesture?.scatter?.objects ?? gesture?.freeErase?.objects ?? project.objects;
  const moving = gesture?.selected?.indices;
  if (moving) {
    const { x, y } = gesture.selected.shift;
    if (x || y) {
      objects = [...objects];
      shiftObjects(selectedObjects(moving), x, y).forEach((object, index) => { objects[moving[index]] = object; });
    }
  }
  const brush = gesture?.detail;
  const lighting = gesture?.light;
  const details = brush?.startProject === project ? brush.stroke.details : project.details;
  const lights = lighting?.startProject === project ? lightsWith(lighting.index, lighting.value) : project.lights;
  const terrainStrokes = gesture?.terrain ? [...project.terrainStrokes, gesture.terrain.stroke] : project.terrainStrokes;
  const actual = { ...project, bounds, objects, details, lights, terrainStrokes };
  const placePoint = gesture?.freePoint ?? pointerWorld;
  const ghost = placePoint && tool === "place" && baseline && project.visibility[activeLayer]
    && (!gesture || gesture.type === "free")
    ? (freePlacement.checked ? freeStamp(placePoint) : { ...pointerTile, ...stampSettings(baseline) }) : null;
  const stamp = pointerTile && !gesture && tool === "stamp" ? stampObjects(pointerTile) : [];
  const preview = ghost ? [ghost] : stamp;
  const fits = preview.every(object => fitsMap(bounds, object));
  ctx.setTransform(view.scale * ratio, 0, 0, view.scale * ratio, view.x * ratio, view.y * ratio);
  const viewBounds = { x: -view.x / view.scale, y: -view.y / view.scale, width: w / view.scale, height: h / view.scale };
  drawMap(ctx, actual, id => artwork.get(variants.get(id)), fits ? preview : [], catalog, viewBounds);
  if (tool === "light") drawLightMarkers(ctx, lights, bounds, lighting?.index ?? activeLight, view.scale);
  if (tool === "polygon" && polygon.length) {
    ctx.save();
    ctx.strokeStyle = "#ffdf80"; ctx.fillStyle = "#ffdf80"; ctx.lineWidth = 1.5 / view.scale;
    ctx.setLineDash([5 / view.scale, 4 / view.scale]);
    ctx.beginPath();
    [...polygon, ...(pointerWorld ? [pointerWorld] : [])].forEach((p, i) => {
      if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    });
    ctx.stroke(); ctx.setLineDash([]);
    for (const p of polygon) { ctx.beginPath(); ctx.arc(p.x, p.y, 3 / view.scale, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  ctx.strokeStyle = "#b5a477";
  ctx.lineWidth = 1 / view.scale;
  ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
  const area = gesture?.area;
  const selectionBox = tool === "select" && visualBounds((moving || selection).map(index => objects[index]));
  const hover = pointerTile && !gesture && !["pan", "select", "light"].includes(tool) && contains(bounds, unitCell(pointerTile));
  const box = area || selectionBox || (hover ? objectBounds(preview) || unitCell(pointerTile) : null);
  if (box) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds.x, bounds.y, bounds.width, bounds.height);
    ctx.clip();
    ctx.strokeStyle = !contains(bounds, box) || tool === "erase" ? "#f99476" : "#ffdf80";
    ctx.lineWidth = 2 / view.scale;
    if (area || selectionBox) {
      ctx.fillStyle = "#ffdf8026";
      ctx.fillRect(box.x, box.y, box.width, box.height);
    }
    ctx.strokeRect(box.x, box.y, box.width, box.height);
    ctx.restore();
  }
  handles.style.left = `${view.x + bounds.x * view.scale}px`;
  handles.style.top = `${view.y + bounds.y * view.scale}px`;
  handles.style.width = `${bounds.width * view.scale}px`;
  handles.style.height = `${bounds.height * view.scale}px`;
  get("zoom").value = `${Math.round(view.scale / SCALE_100 * 100)}%`;
  get("coordinate").value = pointerTile && contains(bounds, { ...pointerTile, width: 1, height: 1 })
    ? `H ${pointerTile.y - bounds.y + 1} · W ${pointerTile.x - bounds.x + 1}` : "";
  if (gesture?.bounds) showDimensions(bounds);
}

function fit() {
  const { width, height, x, y } = project.bounds;
  const gap = 64;
  view.scale = clamp(Math.min((viewport.clientWidth - gap) / width, (viewport.clientHeight - gap) / height),
    MIN_SCALE, MAX_SCALE);
  view.x = (viewport.clientWidth - width * view.scale) / 2 - x * view.scale;
  view.y = (viewport.clientHeight - height * view.scale) / 2 - y * view.scale;
  pointerTile = null;
  pointerWorld = null;
  scheduleDraw();
}

function zoom(factor, point = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 }) {
  const scale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE);
  Object.assign(view, window.LetherelViewportGeometry.zoomAround(view, scale, point));
  pointerTile = null;
  pointerWorld = null;
  scheduleDraw();
}

function commit(next, selected = next.objects === project.objects ? selection : []) {
  projectHistory.record(project);
  project = next;
  selection = selected.filter(index => project.visibility[project.objects[index]?.layer]);
  refresh();
}

function restoreHistory(action) {
  const next = projectHistory[action](project);
  if (!next) return;
  project = next;
  selection = [];
  activeLight = -1;
  refresh();
}

function showDimensions(bounds) {
  get("map-height").value = bounds.height;
  get("map-width").value = bounds.width;
  get("map-size").value = `${bounds.width} × ${bounds.height}`;
}

function showProjectState() {
  const title = get("project-name");
  title.textContent = title.title = projectName === "battlemap" ? "Battlemap" : projectName;
  get("project-state").hidden = project === savedProject;
}

function refresh() {
  showDimensions(project.bounds);
  if (gridFields.width.valueAsNumber !== project.grid.width) gridFields.width.value = project.grid.width;
  if (gridFields.opacity.valueAsNumber !== project.grid.opacity) gridFields.opacity.value = project.grid.opacity;
  gridFields.color.value = project.grid.color;
  gridFields.style.value = project.grid.style;
  get("terrain-joins").value = project.joins.terrain;
  get("continuous-terrain").checked = project.joins.continuous;
  get("linear-joins").checked = project.joins.linear;
  shadowOpacity.value = project.shadows;
  for (const [key, field] of Object.entries(depthFields)) {
    if (field.type === "checkbox") field.checked = project.depth[key]; else field.value = project.depth[key];
  }
  for (const [key, field] of Object.entries(waterFields)) {
    if (field.type === "checkbox") field.checked = project.water[key]; else field.value = project.water[key];
  }
  syncExportFields();
  get("undo").disabled = !projectHistory.canUndo;
  get("redo").disabled = !projectHistory.canRedo;
  showProjectState();
  renderLayers();
  refreshSelection();
  refreshSceneTools();
  scheduleDraw();
}

const eye = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.4"/></svg>';
const eyeClosed = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6ZM4 3l16 18"/></svg>';

function moveGrid(position) {
  if (position === project.grid.position || position < 0 || position > 4) return;
  commit({ ...project, grid: { ...project.grid, position } });
}

function gridArrow(label, glyph, delta) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = glyph;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.dataset.gridDelta = delta;
  const next = project.grid.position + delta;
  button.disabled = next < 0 || next > 4;
  button.addEventListener("click", () => {
    moveGrid(next);
    const same = document.querySelector(`[data-grid-delta="${delta}"]:enabled`);
    (same || document.querySelector(".is-grid .layer-eye"))?.focus();
  });
  return button;
}

function clearDropMark() {
  for (const row of get("layers").children) row.classList.remove("drag-before", "drag-after");
}

function renderLayers() {
  get("layer-shortcut").textContent = LAYERS[activeLayer];
  const signature = JSON.stringify([activeLayer, project.grid.position, project.visibility]);
  if (signature === layerSignature) return;
  layerSignature = signature;
  const displayOrder = layerOrder(project.grid.position).reverse();
  const rows = displayOrder.map(layer => {
    const row = document.createElement("div");
    const shown = project.visibility[layer];
    row.className = "layer";
    row.classList.toggle("is-active", layer === activeLayer);
    row.classList.toggle("is-hidden", !shown);
    row.classList.toggle("is-grid", layer === "grid");
    row.dataset.layer = layer;
    const visibility = document.createElement("button");
    visibility.type = "button";
    visibility.className = "layer-eye";
    visibility.title = `${shown ? "Nascondi" : "Mostra"} ${LAYERS[layer]}`;
    visibility.setAttribute("aria-label", visibility.title);
    visibility.innerHTML = shown ? eye : eyeClosed;
    visibility.addEventListener("click", () => {
      commit({ ...project, visibility: { ...project.visibility, [layer]: !shown } });
      document.querySelector(`[data-layer="${layer}"] .layer-eye`)?.focus();
    });
    row.append(visibility);
    const name = document.createElement(layer === "grid" ? "span" : "button");
    name.className = "layer-name";
    name.textContent = LAYERS[layer];
    row.append(name);
    if (layer === "grid") {
      const handle = document.createElement("span");
      handle.className = "layer-drag";
      handle.textContent = "⠿";
      handle.title = "Trascina GRID tra i livelli";
      handle.draggable = true;
      handle.addEventListener("dragstart", event => {
        draggingGrid = true;
        event.dataTransfer.setData("text/plain", "grid");
        event.dataTransfer.effectAllowed = "move";
      });
      handle.addEventListener("dragend", () => {
        draggingGrid = false;
        clearDropMark();
      });
      row.append(handle, gridArrow("Sposta GRID in alto", "↑", 1), gridArrow("Sposta GRID in basso", "↓", -1));
    } else {
      name.type = "button";
      name.setAttribute("aria-pressed", layer === activeLayer);
      name.addEventListener("click", () => {
        activeLayer = layer;
        if (!allLayers.checked) setSelection(selection.filter(index => project.objects[index].layer === layer));
        renderLayers();
        document.querySelector(`[data-layer="${layer}"] .layer-name`)?.focus();
        scheduleDraw();
      });
      row.addEventListener("dragover", event => {
        if (!draggingGrid) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const rect = row.getBoundingClientRect();
        clearDropMark();
        row.classList.add(event.clientY < rect.top + rect.height / 2 ? "drag-before" : "drag-after");
      });
      row.addEventListener("dragleave", event => {
        if (!row.contains(event.relatedTarget)) row.classList.remove("drag-before", "drag-after");
      });
      row.addEventListener("drop", event => {
        if (!draggingGrid) return;
        event.preventDefault();
        draggingGrid = false;
        const rect = row.getBoundingClientRect();
        const isAbove = event.clientY < rect.top + rect.height / 2;
        const artOrder = layerOrder(0).filter(id => id !== "grid");
        clearDropMark();
        moveGrid(artOrder.indexOf(layer) + Number(isAbove));
      });
    }
    return row;
  });
  get("layers").replaceChildren(...rows);
}

function updateVariation() {
  vary.disabled = !family || family.variants.length < 2;
  chanceField.disabled = vary.disabled || !vary.checked;
}

function showActiveAsset() {
  const shortcut = get("asset-shortcut");
  if (!family) {
    shortcut.textContent = "Scegli asset";
    shortcut.title = "Apri la libreria";
    return;
  }
  shortcut.textContent = family.name;
  shortcut.title = `Apri la libreria · ${family.name}${family.variants.length > 1 ? ` · ${baseline.label}` : ""}`;
}

function selectAsset(nextFamily, { picked, variant } = {}) {
  family = nextFamily;
  baseline = picked ? variants.get(picked.asset) : variant || family.variants[0];
  const unit = project.joins.linear && supportsLinearJoins(baseline.id);
  widthField.value = picked?.width ?? (unit ? 1 : family.width);
  heightField.value = picked?.height ?? (unit ? 1 : family.height);
  assetScale.value = drawingScale(picked);
  if (picked && freePose(picked)) {
    freePlacement.checked = true;
    get("free-size").value = drawingScale(picked);
    get("free-angle").value = Math.round(angleOf(picked)) % 360;
  }
  if (picked) get("wall-mode").checked = Boolean(picked.wall);
  turn = picked?.turn ?? 0;
  if (picked) vary.checked = false;
  get("asset-detail").hidden = false;
  showVariants(family, variant => {
    baseline = variant;
    showActiveAsset();
    catalog.markSelected(family, baseline);
    scheduleDraw();
  }, baseline);
  showActiveAsset();
  catalog.markSelected(family, baseline);
  updateVariation();
  if (picked || !["rectangle", "flood", "terrain", "polygon", "scatter"].includes(tool)) setTool("place");
  else refreshSceneTools();
  scheduleDraw();
}

function rotate() {
  if (!family) return;
  if (freePlacement.checked) {
    get("free-angle").value = (numberField(get("free-angle")) + 90) % 360;
    scheduleDraw();
    return;
  }
  turn = (turn + 1) % 4;
  const width = integerField(widthField);
  widthField.value = integerField(heightField);
  heightField.value = width;
  scheduleDraw();
}

function stampSettings(variant) {
  const wall = get("wall-mode").checked && ["middle", "upper"].includes(activeLayer) && !freePlacement.checked;
  return {
    width: wall ? 1 : integerField(widthField), height: wall ? 1 : integerField(heightField),
    layer: activeLayer, asset: variant.id, turn: wall ? 0 : turn, scale: wall ? 100 : Number(assetScale.value),
    ...(wall ? { wall: true } : {}),
  };
}

function freeStamp(point) {
  const settings = { ...stampSettings(baseline), scale: numberField(get("free-size")) };
  return poseAt(settings, point, numberField(get("free-angle")));
}

function startStroke(kind = tool) {
  if (!["place", "erase"].includes(kind)) return null;
  if (!project.visibility[activeLayer]) {
    status(`${LAYERS[activeLayer]} è nascosto. Riattiva il livello per modificarlo.`, true);
    return null;
  }
  if (kind === "place" && !baseline) {
    status("Scegli un asset dal catalogo.", true);
    return null;
  }
  return {
    startProject: project,
    objects: [...project.objects],
    visited: new Set(),
    last: null,
    count: 0,
    blocked: false,
    layer: activeLayer,
    stamp: kind === "place" ? stampSettings(baseline) : null,
    family,
    baseline,
    chance: vary.checked ? integerField(chanceField) : 0,
  };
}

function stampAt(stroke, point) {
  const variant = chooseVariant(stroke.family.variants, stroke.baseline, stroke.chance);
  return { ...point, ...stroke.stamp, asset: variant.id };
}

function traceStroke(stroke, tile) {
  const { bounds } = stroke.startProject;
  for (const point of tilesBetween(stroke.last || tile, tile)) {
    const cell = { ...point, width: 1, height: 1 };
    if (!contains(bounds, cell)) continue;
    const key = `${point.x},${point.y}`;
    if (stroke.visited.has(key)) continue;
    stroke.visited.add(key);

    if (!stroke.stamp) {
      const index = stroke.objects.findLastIndex(object => object.layer === stroke.layer && contains(object, cell));
      if (index >= 0) {
        stroke.objects.splice(index, 1);
        stroke.count++;
      }
      continue;
    }
    const object = { ...point, ...stroke.stamp };
    if (!contains(bounds, object)) {
      stroke.blocked = true;
      continue;
    }
    stroke.objects.push(stampAt(stroke, point));
    stroke.count++;
  }
  stroke.last = tile;
}

function finishStroke(stroke) {
  if (!stroke || stroke.startProject !== project) return;
  if (!stroke.count) {
    if (stroke.blocked) status("L’ingombro dell’asset supera i bordi della mappa.", true);
    return;
  }
  commit({ ...project, objects: stroke.objects });
  if (stroke.stamp) {
    status(`${stroke.family.name} · ${LAYERS[stroke.layer]} · ${stroke.count} ${stroke.count === 1 ? "posa" : "pose"}`);
  } else {
    status(stroke.count === 1 ? "Asset rimosso." : `${stroke.count} asset rimossi.`);
  }
}

function useTool(tile) {
  const stroke = startStroke();
  if (!stroke) return;
  traceStroke(stroke, tile);
  finishStroke(stroke);
}

function areaFill(area, seed) {
  const stroke = startStroke("place");
  if (!stroke) return;
  if (stroke.stamp.width !== 1 || stroke.stamp.height !== 1) {
    status("Per riempire scegli un asset con ingombro 1 × 1 tile.", true);
    return;
  }
  const cells = indexCells(project, activeLayer);
  const seedCell = seed && cells.get(cellKey(seed));
  const canReplace = cell => !cell || cell.object.width === 1 && cell.object.height === 1;
  if (!canReplace(seedCell)) {
    status("Scegli una tile vuota o con un asset di 1 × 1.", true);
    return;
  }
  const cellFamily = cell => cell ? catalog?.byAsset.get(cell.object.asset)?.id ?? cell.object.asset : null;
  const seedFamily = cellFamily(seedCell);
  const points = seed
    ? floodTiles(project.bounds, seed, tile => {
      const cell = cells.get(cellKey(tile));
      return canReplace(cell) && cellFamily(cell) === seedFamily;
    })
    : rectangleTiles(area);
  const removed = new Set();
  const placed = [];
  for (const point of points) {
    const cell = cells.get(cellKey(point));
    if (!canReplace(cell)) continue;
    const next = stampAt(stroke, point);
    if (cell?.object.asset === next.asset && cell.object.turn === next.turn
        && drawingScale(cell.object) === drawingScale(next)) continue;
    if (cell) removed.add(cell.index);
    placed.push(next);
  }
  if (!placed.length) {
    status("Nessuna tile modificata.");
    return;
  }
  commit({ ...project, objects: [...project.objects.filter((_, index) => !removed.has(index)), ...placed] });
  status(`${placed.length} ${placed.length === 1 ? "tile modificata" : "tile modificate"} · ${LAYERS[activeLayer]}`);
}

function selectionLayers() {
  return allLayers.checked ? visibleLayerOrder(project) : [activeLayer];
}

function selectedObjects(indices = selection) {
  return indices.map(index => project.objects[index]);
}

function refreshSelection() {
  const count = selection.length;
  get("selection-bar").hidden = tool !== "select";
  get("selection-count").value = count ? `${count} ${count === 1 ? "asset selezionato" : "asset selezionati"}` : "";
  for (const id of ["duplicate-selection", "rotate-selection", "delete-selection", "name-stamp"]) get(id).disabled = !count;
  const scales = new Set(selection.map(index => drawingScale(project.objects[index])));
  selectionScale.disabled = !count;
  selectionScale.value = scales.size === 1 ? scales.values().next().value : "";
  const selected = count === 1 ? project.objects[selection[0]] : null;
  const wall = get("selection-wall");
  wall.disabled = !count || selection.some(i => {
    const o = project.objects[i];
    return o.width !== 1 || o.height !== 1 || drawingScale(o) !== 100 || o.offsetX || o.offsetY || o.angle;
  });
  wall.checked = Boolean(count && selection.every(i => project.objects[i].wall));
  const waterModes = new Set(selection.map(i => project.objects[i].waterMode ?? "auto"));
  get("selection-water").disabled = !count;
  get("selection-water").value = waterModes.size === 1 ? waterModes.values().next().value : "";
  for (const [id, value] of [["selection-size", selected && drawingScale(selected)],
    ["selection-angle", selected && Math.round(angleOf(selected)) % 360]]) {
    get(id).disabled = !selected;
    get(id).value = selected ? value : "";
  }
  if (!count) get("new-stamp").hidden = true;
}

function setSelection(indices) {
  selection = [...new Set(indices)].sort((a, b) => a - b);
  refreshSelection();
  scheduleDraw();
}

function updateSelected(indices, replacements) {
  if (!replacements.every(object => fitsMap(project.bounds, object))) {
    status("La selezione supera i bordi della mappa.", true);
    setSelection(indices);
    return;
  }
  const objects = [...project.objects];
  indices.forEach((index, i) => { objects[index] = replacements[i]; });
  commit({ ...project, objects }, indices);
}

function transformSelection(action) {
  const group = selectedObjects();
  if (!group.length) return;
  if (action === "delete") {
    const removed = new Set(selection);
    commit({ ...project, objects: project.objects.filter((_, index) => !removed.has(index)) });
  } else if (action === "rotate") {
    updateSelected(selection, rotateObjects(group, objectBounds(group)));
  } else {
    const plus = shiftObjects(group, 1, 1);
    const minus = shiftObjects(group, -1, -1);
    const copies = [plus, minus, group].find(list => list.every(object => contains(project.bounds, object)));
    if (!copies) {
      status("La selezione supera i bordi della mappa.", true);
      return;
    }
    const start = project.objects.length;
    commit({ ...project, objects: [...project.objects, ...copies] }, copies.map((_, index) => start + index));
  }
}

function finishSelection(brush, tile) {
  const result = finishSelectionDrag(project, selection, selectionLayers(), brush, tile);
  if (!result) return;
  if (result.replacements) updateSelected(result.indices, result.replacements);
  else setSelection(result.indices);
}

function pickAsset(tile) {
  const index = hitObject(project, pointerWorld || { x: tile.x + .5, y: tile.y + .5 }, visibleLayerOrder(project));
  if (index < 0) return;
  const object = project.objects[index];
  const next = catalog?.byAsset.get(object.asset);
  if (!next) {
    status("L’asset selezionato non è disponibile nella libreria locale.", true);
    return;
  }
  activeLayer = object.layer;
  renderLayers();
  selectAsset(next, { picked: object });
  status(`${next.name} prelevato · ${LAYERS[activeLayer]}`);
}

function refreshStamps(value = stampSelect.value) {
  stampSelect.replaceChildren(new Option(stamps.length ? "Scegli timbro" : "Nessun timbro", ""),
    ...stamps.map(stamp => new Option(stamp.name, stamp.id)));
  stampSelect.value = stamps.some(stamp => stamp.id === value) ? value : "";
  updateStampActions();
}

function updateStampActions() {
  get("use-stamp").disabled = get("remove-stamp").disabled = !stampSelect.value;
}

function saveStamps(next, selected) {
  try {
    writeStamps(next);
    stamps = next;
    refreshStamps(selected);
    return true;
  } catch {
    status("Impossibile salvare i timbri in questo browser.", true);
    return false;
  }
}

function stampObjects(tile) {
  return activeStamp ? shiftObjects(activeStamp.objects, tile.x, tile.y) : [];
}

function placeGroup(tile) {
  const objects = stampObjects(tile);
  if (!objects.length) return;
  if (!objects.every(object => contains(project.bounds, object))) {
    status("Il timbro supera i bordi della mappa.", true);
    return;
  }
  commit({ ...project, objects: [...project.objects, ...objects] });
  status(`${activeStamp.name} · ${objects.length} asset piazzati`);
}

function startDetails(erase = false) {
  if (!project.visibility.ground) {
    status("Mostra Ground Level per modificare i dettagli del suolo.", true);
    return null;
  }
  const kind = get("detail-kind").value;
  const tracks = kind === "track" && !erase;
  const needed = tracks ? [0, 1, 2, 3].map(step => detailAsset(kind, step)) : [detailAsset(kind)];
  if (!erase && needed.some(id => !variants.has(id))) {
    status("Il foglio dei dettagli non è disponibile nella libreria locale.", true);
    return null;
  }
  const density = integerField(get("detail-density"));
  const stroke = tracks ? trackStroke(project.details, numberField(get("track-spacing")),
    integerField(get("track-wear")), Math.floor(Math.random() * 2147483647))
    : detailStroke(project.details, kind, density, erase);
  return { startProject: project, stroke, tracks };
}

function moveDetails(session, point, tile) {
  if (!session) return;
  if (session.tracks) traceTrack(session.stroke, project.bounds, boundedPoint(point));
  else traceDetails(session.stroke, project.bounds, tile);
}

function finishDetails(session) {
  if (session?.startProject !== project) return;
  if (session.tracks) finishTrack(session.stroke, project.bounds);
  if (!session.stroke.count) return;
  const { details, count, erase, kind } = session.stroke;
  commit({ ...project, details });
  status(erase ? `${count} ${count === 1 ? "dettaglio rimosso" : "dettagli rimossi"}.` : `${DETAILS[kind].label} · ${count}`);
}

function refreshSceneTools() {
  get("detail-bar").hidden = tool !== "details";
  get("light-bar").hidden = tool !== "light";
  get("terrain-bar").hidden = !["terrain", "polygon"].includes(tool);
  get("polygon-bar").hidden = tool !== "polygon";
  get("scatter-bar").hidden = tool !== "scatter";
  const contextual = { select: "Selezione", details: "Dettagli", terrain: "Terreno", polygon: "Area terreno", scatter: "Gruppi", light: "Luce" };
  const context = contextual[tool];
  get("properties-title").textContent = context || "Proprietà asset";
  get("properties-empty").hidden = Boolean(context || family);
  get("placement-options").hidden = !family;
  const selected = project.lights[activeLight];
  get("delete-light").disabled = !selected;
  if (selected) {
    for (const [field, input] of Object.entries(lightFields)) input.value = selected[field];
  }
}

function lightSettings() {
  const { min, max, step } = LIGHT_RADIUS;
  const radius = lightFields.radius.valueAsNumber || DEFAULT_LIGHT.radius;
  return {
    color: lightFields.color.value,
    radius: clamp(Math.round(radius / step) * step, min, max),
    intensity: integerField(lightFields.intensity),
  };
}

function lightsWith(index, value) {
  const lights = [...project.lights];
  lights[index] = value;
  return lights;
}

function startLight(point) {
  const { bounds } = project;
  if (point.x < bounds.x || point.y < bounds.y
      || point.x >= bounds.x + bounds.width || point.y >= bounds.y + bounds.height) return null;
  const reach = clamp(12 / view.scale, .13, .48);
  const index = project.lights.findLastIndex(light => Math.hypot(light.x - point.x, light.y - point.y) <= reach);
  const initial = project.lights[index];
  const value = initial || { ...roundTilePoint(point), ...lightSettings() };
  return {
    startProject: project, index: initial ? index : project.lights.length, initial, value,
    dx: initial ? initial.x - point.x : 0, dy: initial ? initial.y - point.y : 0,
  };
}

function moveLight(draft, point) {
  const bounds = project.bounds;
  draft.value = { ...draft.value, ...roundTilePoint({
    x: clamp(point.x + draft.dx, bounds.x, bounds.x + bounds.width - .01),
    y: clamp(point.y + draft.dy, bounds.y, bounds.y + bounds.height - .01),
  }) };
}

function finishLight(draft) {
  if (draft?.startProject !== project) return;
  activeLight = draft.index;
  if (!draft.initial || draft.initial.x !== draft.value.x || draft.initial.y !== draft.value.y) {
    commit({ ...project, lights: lightsWith(draft.index, draft.value) });
    status(draft.initial ? "Luce spostata." : "Luce piazzata.");
  } else refreshSceneTools();
}

function updateLightSettings() {
  const settings = lightSettings();
  for (const [field, input] of Object.entries(lightFields)) input.value = settings[field];
  const light = project.lights[activeLight];
  if (light && Object.keys(settings).some(field => light[field] !== settings[field])) {
    commit({ ...project, lights: lightsWith(activeLight, { ...light, ...settings }) });
  }
}

function deleteLight() {
  if (!project.lights[activeLight]) return;
  const lights = project.lights.toSpliced(activeLight, 1);
  activeLight = -1;
  commit({ ...project, lights });
  status("Luce rimossa.");
}

function boundedPoint(point) {
  const b = project.bounds;
  return { x: clamp(point.x, b.x, b.x + b.width - .001), y: clamp(point.y, b.y, b.y + b.height - .001) };
}

function startTerrain(point, erase) {
  if (!project.visibility.ground) { status("Mostra Ground Level per dipingere il terreno.", true); return null; }
  if (!erase && (!baseline || family?.category !== "Terreni e pavimenti")) {
    status("Scegli un asset della categoria Terreni e pavimenti.", true); return null;
  }
  const stroke = { asset: erase ? null : baseline.id, radius: numberField(get("terrain-radius")),
    hardness: numberField(get("terrain-hardness")), roughness: numberField(get("terrain-roughness")),
    opacity: numberField(get("terrain-opacity")), seed: Math.floor(Math.random() * 2147483647), points: [] };
  strokePoints(stroke.points, boundedPoint(point), stroke.radius * .22);
  return { startProject: project, stroke };
}

function moveTerrain(draft, point) {
  if (draft) strokePoints(draft.stroke.points, boundedPoint(point), draft.stroke.radius * .22);
}

function finishTerrain(draft) {
  if (draft?.startProject !== project) return;
  commit({ ...project, terrainStrokes: [...project.terrainStrokes, draft.stroke] });
  status(draft.stroke.asset ? "Terreno dipinto." : "Terreno dipinto cancellato.");
}

function refreshPolygon() {
  get("polygon-count").textContent = `${polygon.length} vertici`;
  get("polygon-finish").disabled = polygon.length < 3;
  get("polygon-back").disabled = !polygon.length;
  scheduleDraw();
}

function addPolygon(point) {
  if (!project.visibility.ground) { status("Mostra Ground Level per dipingere il terreno.", true); return; }
  if (!get("terrain-erase").checked && (!baseline || family?.category !== "Terreni e pavimenti")) {
    status("Scegli un asset della categoria Terreni e pavimenti.", true); return;
  }
  const p = boundedPoint(point), last = polygon.at(-1);
  if (last && Math.hypot(p.x - last.x, p.y - last.y) < .02) return;
  polygon.push(roundTilePoint(p)); refreshPolygon();
}

function finishPolygon() {
  if (polygon.length < 3) return;
  const stroke = { shape: "polygon", asset: get("terrain-erase").checked ? null : baseline?.id,
    radius: .25, hardness: numberField(get("terrain-hardness")), roughness: numberField(get("terrain-roughness")),
    opacity: numberField(get("terrain-opacity")), seed: Math.floor(Math.random() * 2147483647), points: polygon };
  if (stroke.asset === undefined) return;
  commit({ ...project, terrainStrokes: [...project.terrainStrokes, stroke] });
  polygon = []; refreshPolygon(); status("Area di terreno dipinta.");
}

function startScatter(point) {
  if (!project.visibility[activeLayer] || !baseline) {
    status("Scegli un asset e mostra il livello attivo.", true); return null;
  }
  const minScale = numberField(get("scatter-min")), maxScale = numberField(get("scatter-max"));
  const settings = { radius: numberField(get("scatter-radius")), count: numberField(get("scatter-count")),
    spacing: numberField(get("scatter-spacing")), minScale: Math.min(minScale, maxScale),
    maxScale: Math.max(minScale, maxScale), rotate: get("scatter-rotate").checked };
  const draft = { startProject: project, settings, random: randomSeed(Math.floor(Math.random() * 2147483647)),
    objects: [...project.objects], centers: project.objects.filter(o => o.layer === activeLayer).map(centerOf),
    assets: vary.checked ? family.variants.map(v => v.id) : [baseline.id],
    base: { width: integerField(widthField), height: integerField(heightField), layer: activeLayer,
      asset: baseline.id, turn: 0, x: 0, y: 0 }, points: [], limit: project.objects.length + 2000 };
  moveScatter(draft, point);
  return draft;
}

function moveScatter(draft, point) {
  if (!draft) return;
  const from = draft.points.length;
  strokePoints(draft.points, boundedPoint(point), Math.max(.25, draft.settings.radius * .75), 1000);
  for (const p of draft.points.slice(from)) scatterAt(draft, p, project.bounds);
}

function finishScatter(draft) {
  if (draft?.startProject !== project) return;
  const count = draft.objects.length - project.objects.length;
  if (count) { commit({ ...project, objects: draft.objects }); status(`${count} asset distribuiti.`); }
}

function finishFree(point) {
  if (!baseline || !project.visibility[activeLayer]) return;
  const object = freeStamp(point);
  if (!fitsMap(project.bounds, object)) { status("L’asset supera i bordi della mappa.", true); return; }
  object.asset = chooseVariant(family.variants, baseline, vary.checked ? integerField(chanceField) : 0).id;
  commit({ ...project, objects: [...project.objects, object] });
  status(`${family.name} · ${LAYERS[activeLayer]}`);
}

function startFreeErase(point) {
  if (!project.visibility[activeLayer]) return null;
  const draft = { startProject: project, objects: [...project.objects], points: [], removed: new Set(), count: 0 };
  moveFreeErase(draft, point);
  return draft;
}

function moveFreeErase(draft, point) {
  if (!draft) return;
  const from = draft.points.length;
  strokePoints(draft.points, boundedPoint(point), .12);
  for (const p of draft.points.slice(from)) {
    const index = hitObject(project, p, [activeLayer]);
    if (index < 0 || draft.removed.has(index)) continue;
    draft.removed.add(index);
    const current = draft.objects.indexOf(project.objects[index]);
    if (current >= 0) { draft.objects.splice(current, 1); draft.count++; }
  }
}

function eventPoint(event) {
  const rect = viewport.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function worldPoint(point) {
  return { x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale };
}

function pointTile(point) {
  const { x, y } = worldPoint(point);
  return { x: Math.floor(x), y: Math.floor(y) };
}

function beginPointer(event) {
  if (gesture || ![0, 1].includes(event.button)) return;
  const point = eventPoint(event);
  if (tool === "polygon" && !spaceHeld && event.button === 0 && !event.target.dataset.edge) {
    const world = worldPoint(point);
    if (contains(project.bounds, unitCell(pointTile(point)))) addPolygon(world);
    pointerWorld = world; canvas.focus({ preventScroll: true }); event.preventDefault(); return;
  }
  const isPan = tool === "pan" || spaceHeld || event.button === 1;
  const edge = isPan ? "" : event.target.dataset.edge;
  const type = isPan ? "pan" : edge ? "resize" : freePlacement.checked && tool === "place" ? "free"
    : tool === "erase" && (freePlacement.checked || project.objects.some(o => o.layer === activeLayer && freePose(o)))
      ? "free-erase" : ["place", "erase"].includes(tool) ? "stroke" : tool;
  const start = pointTile(point);
  const world = worldPoint(point);
  if (["free", "free-erase", "terrain", "scatter", "details"].includes(type)
      && !contains(project.bounds, unitCell(start))) return;
  pointerWorld = world;
  gesture = { type, edge, point, start, id: event.pointerId, view: { ...view } };
  if (type === "stroke") {
    gesture.stroke = startStroke();
    if (gesture.stroke) traceStroke(gesture.stroke, start);
  } else if (type === "rectangle") {
    gesture.area = clipRectangle(project.bounds, unitCell(start));
  } else if (type === "select") {
    gesture.selected = startSelectionDrag(project, selection, selectionLayers(), world,
      { additive: event.shiftKey, freePlacement: freePlacement.checked });
  } else if (type === "details") {
    gesture.detail = startDetails(event.shiftKey || get("erase-details").checked);
    moveDetails(gesture.detail, world, start);
  } else if (type === "terrain") {
    gesture.terrain = startTerrain(world, event.shiftKey || get("terrain-erase").checked);
  } else if (type === "scatter") {
    gesture.scatter = startScatter(world);
  } else if (type === "free") {
    gesture.freePoint = world;
  } else if (type === "free-erase") {
    gesture.freeErase = startFreeErase(world);
  } else if (type === "light") {
    gesture.light = startLight(worldPoint(point));
  }
  scheduleDraw();
  viewport.setPointerCapture(event.pointerId);
  viewport.classList.toggle("is-panning", isPan);
  if (event.pointerType === "mouse") canvas.focus({ preventScroll: true });
  event.preventDefault();
}

function updatePointer(event) {
  const point = eventPoint(event);
  if (gesture && gesture.id !== event.pointerId) return;
  if (gesture?.type === "pan") {
    view.x = gesture.view.x + point.x - gesture.point.x;
    view.y = gesture.view.y + point.y - gesture.point.y;
  } else if (gesture?.type === "resize") {
    const dx = Math.round((point.x - gesture.point.x) / view.scale);
    const dy = Math.round((point.y - gesture.point.y) / view.scale);
    gesture.bounds = resizeBounds(project.bounds, gesture.edge, dx, dy);
  }
  pointerTile = pointTile(point);
  pointerWorld = worldPoint(point);
  if (gesture?.stroke) traceStroke(gesture.stroke, pointerTile);
  if (gesture?.detail) moveDetails(gesture.detail, pointerWorld, pointerTile);
  if (gesture?.terrain) moveTerrain(gesture.terrain, pointerWorld);
  if (gesture?.scatter) moveScatter(gesture.scatter, pointerWorld);
  if (gesture?.freeErase) moveFreeErase(gesture.freeErase, pointerWorld);
  if (gesture?.type === "free") gesture.freePoint = pointerWorld;
  if (gesture?.light) moveLight(gesture.light, worldPoint(point));
  if (gesture?.type === "rectangle" || gesture?.selected && !gesture.selected.indices) {
    gesture.area = clipRectangle(project.bounds, tileRectangle(gesture.start, pointerTile));
  }
  if (gesture?.selected?.indices) {
    gesture.selected.shift = gesture.selected.free
      ? { x: Math.round((pointerWorld.x - gesture.selected.origin.x) * 1000) / 1000,
          y: Math.round((pointerWorld.y - gesture.selected.origin.y) * 1000) / 1000 }
      : { x: pointerTile.x - gesture.start.x, y: pointerTile.y - gesture.start.y };
  }
  scheduleDraw();
}

function endPointer(event, cancelled) {
  if (!gesture || gesture.id !== event.pointerId) return;
  if (!cancelled) updatePointer(event);
  const finished = gesture;
  gesture = null;
  viewport.classList.remove("is-panning");
  if (!cancelled && finished.type === "resize" && finished.bounds) {
    const bounds = finished.bounds;
    if (Object.keys(bounds).some(key => bounds[key] !== project.bounds[key])) {
      commit({ ...project, bounds });
      status(`Mappa ridimensionata a ${bounds.height} × ${bounds.width} tile.`);
    }
  }
  if (!cancelled) {
    finishStroke(finished.stroke);
    finishDetails(finished.detail);
    finishLight(finished.light);
    finishTerrain(finished.terrain);
    finishScatter(finished.scatter);
    if (finished.type === "free") finishFree(finished.freePoint);
    if (finished.freeErase?.count && finished.freeErase.startProject === project) {
      commit({ ...project, objects: finished.freeErase.objects });
      status(`${finished.freeErase.count} asset rimossi.`);
    }
    if (finished.type === "rectangle" && finished.area) areaFill(finished.area);
    if (finished.type === "select") finishSelection(finished, pointerTile);
    if (["flood", "pick", "stamp"].includes(finished.type)
        && finished.start.x === pointerTile.x && finished.start.y === pointerTile.y) tileAction(pointerTile);
  }
  showDimensions(project.bounds);
  if (event.pointerType !== "mouse") { pointerTile = null; pointerWorld = null; }
  scheduleDraw();
}

function setTool(next, { reveal = false } = {}) {
  if (next !== "polygon" && polygon.length) { polygon = []; refreshPolygon(); }
  tool = next;
  viewport.dataset.tool = tool;
  if (tool === "stamp") {
    get("asset-shortcut").textContent = `Timbro · ${activeStamp.name}`;
    get("asset-shortcut").title = activeStamp.name;
  } else showActiveAsset();
  document.querySelectorAll("[data-tool].tool").forEach(button => button.setAttribute("aria-pressed", button.dataset.tool === tool));
  const instructions = {
    place: "Trascina per piazzare asset.",
    erase: "Trascina per cancellare sul livello attivo.",
    rectangle: "Trascina un rettangolo per riempirlo con un asset di 1 × 1.",
    flood: "Clicca una tile per riempire l’area contigua dello stesso tipo.",
    terrain: "Seleziona un terreno e trascina per dipingerlo sul Ground Level. Maiusc cancella.",
    polygon: "Scegli un terreno, clicca i vertici e chiudi l’area. Invio conferma, Esc annulla.",
    scatter: "Scegli un asset e trascina per distribuirne un gruppo.",
    select: "Trascina un asset per spostarlo. Trascina da uno spazio vuoto o tieni premuto Maiusc per selezionare un’area.",
    pick: "Clicca un asset per riprendere variante, ingombro, rotazione e livello.",
    pan: "Trascina per spostare l’inquadratura.",
    stamp: "Clicca per piazzare il timbro sui livelli originali.",
    details: "Trascina per dipingere dettagli. Tieni premuto Maiusc per cancellarli.",
    light: "Clicca per aggiungere una luce. Clicca o trascina una luce esistente per modificarla.",
  };
  get("canvas-help").textContent = `${instructions[tool]} Rotella per lo zoom, Spazio + trascina per spostarti.`;
  get("placement-options").open = ["place", "erase", "rectangle", "flood"].includes(tool);
  refreshSelection();
  refreshSceneTools();
  if (reveal) {
    if (["select", "light", "details"].includes(tool) || baseline && ["terrain", "polygon", "scatter"].includes(tool)) {
      workspace.showPanel("properties");
    } else if (["place", "terrain", "polygon", "scatter", "rectangle", "flood"].includes(tool)) workspace.showPanel("assets");
  }
  scheduleDraw();
}

function tileAction(tile) {
  if (!contains(project.bounds, unitCell(tile))) return;
  if (tool === "flood") areaFill(null, tile);
  else if (tool === "rectangle") areaFill(unitCell(tile));
  else if (tool === "pick") pickAsset(tile);
  else if (tool === "stamp") placeGroup(tile);
  else if (tool === "place" && freePlacement.checked) finishFree({ x: tile.x + .5, y: tile.y + .5 });
  else if (tool === "terrain") finishTerrain(startTerrain({ x: tile.x + .5, y: tile.y + .5 }, get("terrain-erase").checked));
  else if (tool === "scatter") finishScatter(startScatter({ x: tile.x + .5, y: tile.y + .5 }));
  else if (tool === "light") finishLight(startLight({ x: tile.x + .5, y: tile.y + .5 }));
  else if (tool === "details") {
    const brush = startDetails(get("erase-details").checked);
    if (!brush) return;
    moveDetails(brush, { x: tile.x + .5, y: tile.y + .5 }, tile);
    finishDetails(brush);
  }
  else if (tool === "select") {
    const index = objectAt(project, tile, selectionLayers());
    setSelection(index < 0 ? [] : [index]);
  } else useTool(tile);
}

function replaceProject(next, name) {
  projectHistory.clear();
  project = next;
  savedProject = next;
  projectName = name;
  activeLayer = "middle";
  selection = [];
  activeLight = -1;
  refresh();
  fit();
}

function mayReplace() {
  return project === savedProject || confirm("Sostituire la mappa corrente? Le modifiche al progetto aperto andranno perse.");
}

function missingAssets() {
  const ids = [...project.objects.map(object => object.asset), ...project.details.map(mark => detailAsset(mark.kind, mark.step)),
    ...project.terrainStrokes.filter(stroke => stroke.asset).map(stroke => stroke.asset)];
  return new Set(ids.filter(id => !variants.has(id))).size;
}

async function openProject(file) {
  if (!file) return;
  try {
    const next = parseProject(await file.text());
    if (!mayReplace()) return;
    replaceProject(next, file.name.replace(/\.json$/i, ""));
    const missing = catalog ? missingAssets() : 0;
    status(missing ? `Progetto aperto · ${missing} asset non disponibili nella libreria locale.` : "Progetto aperto.", Boolean(missing));
  } catch (error) {
    status(`Impossibile aprire il progetto. ${error.message}`, true);
  }
}

function download(blob, extension, name = projectName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name || "battlemap"}.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function saveProject() {
  const blob = new Blob([JSON.stringify(project, null, 2) + "\n"], { type: "application/json" });
  download(blob, "json");
  savedProject = project;
  showProjectState();
  status("Progetto JSON scaricato.");
}

function readExportSettings() {
  return { include: get("export-grid").checked, color: exportFields.color.value,
    opacity: integerField(exportFields.opacity), width: numberField(exportFields.width) };
}

function setExportFields(settings) {
  get("export-grid").checked = settings.include;
  for (const [key, field] of Object.entries(exportFields)) field.value = settings[key];
}

function syncExportFields() {
  const settings = project.exportSettings;
  get("export-preset").value = settings?.preset ?? "preview";
  if (!settings || settings.preset === "preview") {
    setExportFields({ ...project.grid, include: project.visibility.grid });
  } else setExportFields(settings);
}

get("export-preset").addEventListener("change", event => {
  const name = event.target.value, preset = EXPORT_GRIDS[name];
  if (preset) setExportFields(preset);
  if (name === "preview") setExportFields({ ...project.grid, include: project.visibility.grid });
  if (name === "custom" && !preset) setExportFields(readExportSettings());
  commit({ ...project, exportSettings: { preset: name, ...readExportSettings() } });
});
for (const field of [get("export-grid"), ...Object.values(exportFields)]) {
  field.addEventListener("change", () => {
    get("export-preset").value = "custom";
    commit({ ...project, exportSettings: { preset: "custom", ...readExportSettings() } });
  });
}

async function makePng(snapshot, settings) {
  const scene = exportScene(snapshot, settings);
  const assets = [...mapArtIds(scene, catalog)];
  const art = await Promise.all(assets.map(id => variants.has(id) ? artwork.load(variants.get(id)) : null));
  const missing = art.filter(result => !result).length;
  if (missing) throw new Error(`${missing} asset visibili non disponibili. Verifica la libreria locale.`);
  const target = document.createElement("canvas");
  const { bounds } = scene;
  const pixels = Math.floor(Math.min(192, 8192 / Math.max(bounds.width, bounds.height),
    Math.sqrt(28_000_000 / (bounds.width * bounds.height))));
  target.width = bounds.width * pixels;
  target.height = bounds.height * pixels;
  const output = target.getContext("2d");
  output.setTransform(pixels, 0, 0, pixels, -bounds.x * pixels, -bounds.y * pixels);
  drawMap(output, scene, id => artwork.get(variants.get(id)), [], catalog);
  const blob = await new Promise(resolve => target.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Il browser non ha potuto creare l’immagine.");
  return { blob, width: target.width, height: target.height, pixels };
}

function printerReady(target) {
  let clear;
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Battlemap Printer non ha risposto.")), 20_000);
    const onMessage = event => {
      if (event.origin === location.origin && event.source === target
          && event.data?.type === "letherel-printer-ready") resolve();
    };
    clear = () => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
    window.addEventListener("message", onMessage);
  });
  return { ready, clear };
}

async function exportPng(toPrinter = false) {
  const snapshot = project;
  const name = projectName || "battlemap";
  const settings = readExportSettings();
  const target = toPrinter ? window.open("../battlemap-printer/index.html?from=editor", "_blank") : null;
  if (toPrinter && !target) {
    status("Consenti l’apertura di una nuova scheda per inviare la mappa al Printer.", true);
    return;
  }
  const destination = target && printerReady(target);
  const buttons = [get("export-png"), get("send-printer")];
  buttons.forEach(button => { button.disabled = true; });
  status("Preparazione PNG…");
  try {
    const [image] = await Promise.all([makePng(snapshot, settings), destination?.ready]);
    if (target) {
      if (target.closed) throw new Error("Battlemap Printer è stato chiuso.");
      target.postMessage({
        type: "letherel-printer-image", blob: image.blob, name,
        width: snapshot.bounds.width, height: snapshot.bounds.height,
      }, location.origin);
      status("Mappa inviata al Printer · 1 tile = 1 pollice.");
    } else {
      download(image.blob, "png", name);
      status(`PNG scaricato · ${image.width} × ${image.height} px · ${image.pixels} px per tile.`);
    }
  } catch (error) {
    status(`Esportazione fallita. ${error.message}`, true);
  } finally {
    destination?.clear();
    buttons.forEach(button => { button.disabled = false; });
  }
}

get("dimensions").addEventListener("submit", event => {
  event.preventDefault();
  const width = integerField(get("map-width"));
  const height = integerField(get("map-height"));
  const current = project.bounds;
  if (width === current.width && height === current.height) return;
  const bounds = resizeBounds(current, "se", width - current.width, height - current.height);
  commit({ ...project, bounds });
  fit();
});
Object.entries(gridFields).forEach(([key, field]) => field.addEventListener("change", () => {
  const value = field.type === "number" ? clamp(field.valueAsNumber || Number(field.min), Number(field.min), Number(field.max)) : field.value;
  const normalized = key === "width" ? Math.round(value * 2) / 2 : key === "opacity" ? Math.round(value) : value;
  field.value = normalized;
  if (project.grid[key] !== normalized) commit({ ...project, grid: { ...project.grid, [key]: normalized } });
}));
get("terrain-joins").addEventListener("change", event => {
  commit({ ...project, joins: { ...project.joins, terrain: event.target.value } });
});
get("continuous-terrain").addEventListener("change", event => {
  commit({ ...project, joins: { ...project.joins, continuous: event.target.checked } });
});
get("linear-joins").addEventListener("change", event => {
  commit({ ...project, joins: { ...project.joins, linear: event.target.checked } });
});
shadowOpacity.addEventListener("change", () => {
  const shadows = integerField(shadowOpacity);
  shadowOpacity.value = shadows;
  if (shadows !== project.shadows) commit({ ...project, shadows });
});
for (const field of Object.values(waterFields)) field.addEventListener("change", () => {
  const water = Object.fromEntries(Object.entries(waterFields).map(([key, input]) => [
    key, input.type === "checkbox" ? input.checked : integerField(input),
  ]));
  commit({ ...project, water });
});
for (const field of Object.values(depthFields)) field.addEventListener("change", () => {
  const depth = Object.fromEntries(Object.entries(depthFields).map(([key, input]) => [
    key, input.type === "checkbox" ? input.checked : integerField(input),
  ]));
  commit({ ...project, depth });
});
for (const input of Object.values(lightFields)) input.addEventListener("change", updateLightSettings);
get("delete-light").addEventListener("click", deleteLight);
get("polygon-finish").addEventListener("click", finishPolygon);
get("polygon-back").addEventListener("click", () => { polygon.pop(); refreshPolygon(); });
get("polygon-cancel").addEventListener("click", () => { polygon = []; refreshPolygon(); });
document.querySelectorAll(".tool").forEach(button => button.addEventListener("click", () => setTool(button.dataset.tool, { reveal: true })));
allLayers.addEventListener("change", () => {
  if (!allLayers.checked) setSelection(selection.filter(index => project.objects[index].layer === activeLayer));
});
get("duplicate-selection").addEventListener("click", () => transformSelection("duplicate"));
get("rotate-selection").addEventListener("click", () => transformSelection("rotate"));
get("delete-selection").addEventListener("click", () => transformSelection("delete"));
selectionScale.addEventListener("change", () => {
  const scale = Number(selectionScale.value);
  const objects = selectedObjects();
  if (DRAW_SCALES.includes(scale) && objects.some(object => drawingScale(object) !== scale)) {
    updateSelected(selection, objects.map(object => ({ ...object, scale })));
  }
});
get("selection-wall").addEventListener("change", event => {
  const wall = event.target.checked, objects = [...project.objects];
  for (const index of selection) objects[index] = { ...objects[index], wall };
  commit({ ...project, objects, joins: { ...project.joins, linear: wall || project.joins.linear } }, selection);
});
get("selection-water").addEventListener("change", event => {
  const waterMode = event.target.value, objects = [...project.objects];
  for (const index of selection) objects[index] = { ...objects[index], waterMode };
  commit({ ...project, objects }, selection);
});
for (const [id, key] of [["selection-size", "scale"], ["selection-angle", "angle"]]) {
  get(id).addEventListener("change", () => {
    if (selection.length !== 1) return;
    const object = selectedObjects()[0], value = integerField(get(id));
    const next = key === "angle" ? poseAt(toFree(object), centerOf(object), value)
      : { ...toFree(object), scale: value };
    updateSelected(selection, [next]);
  });
}
get("name-stamp").addEventListener("click", () => {
  workspace.showPanel("assets", { open: true });
  get("stamps-panel").open = true;
  get("new-stamp").hidden = false;
  get("stamp-name").focus();
});
get("new-stamp").addEventListener("submit", event => {
  event.preventDefault();
  const field = get("stamp-name");
  const name = field.value.trim();
  if (!name || !selection.length) return;
  const stamp = createStamp(name, selectedObjects());
  if (saveStamps([...stamps, stamp], stamp.id)) {
    field.value = "";
    event.target.hidden = true;
    status(`Timbro «${name}» salvato.`);
  }
});
stampSelect.addEventListener("change", updateStampActions);
get("use-stamp").addEventListener("click", () => {
  const stamp = stamps.find(item => item.id === stampSelect.value);
  if (!stamp) return;
  if (stamp.objects.some(object => !variants.has(object.asset))) {
    status("Il timbro richiede asset assenti dalla libreria locale.", true);
    return;
  }
  activeStamp = stamp;
  setTool("stamp");
  workspace.closePanel(false);
  canvas.focus({ preventScroll: true });
  status(`Timbro «${stamp.name}» pronto per la posa.`);
});
get("remove-stamp").addEventListener("click", () => {
  const stamp = stamps.find(item => item.id === stampSelect.value);
  if (!stamp || !confirm(`Rimuovere il timbro «${stamp.name}» dalla libreria?`)) return;
  if (saveStamps(stamps.filter(item => item !== stamp), "") && activeStamp === stamp) {
    activeStamp = null;
    setTool("place");
  }
});
get("fit").addEventListener("click", fit);
get("zoom-out").addEventListener("click", () => zoom(1 / 1.25));
get("zoom-in").addEventListener("click", () => zoom(1.25));
get("undo").addEventListener("click", () => restoreHistory("undo"));
get("redo").addEventListener("click", () => restoreHistory("redo"));
get("rotate").addEventListener("click", rotate);
assetScale.addEventListener("change", scheduleDraw);
for (const field of [freePlacement, get("free-size"), get("free-angle")]) field.addEventListener("change", () => {
  if (freePlacement.checked) get("wall-mode").checked = false;
  scheduleDraw();
});
get("wall-mode").addEventListener("change", event => {
  if (event.target.checked) {
    freePlacement.checked = false;
    if (!project.joins.linear) commit({ ...project, joins: { ...project.joins, linear: true } });
  }
  scheduleDraw();
});
vary.addEventListener("change", updateVariation);
[widthField, heightField, chanceField].forEach(field => field.addEventListener("change", () => {
  field.value = integerField(field);
  scheduleDraw();
}));
viewport.addEventListener("wheel", event => {
  event.preventDefault();
  if (!gesture) zoom(Math.exp(-clamp(event.deltaY, -500, 500) * .0018), eventPoint(event));
}, { passive: false });
viewport.addEventListener("pointerdown", beginPointer);
viewport.addEventListener("pointermove", updatePointer);
viewport.addEventListener("pointerup", event => endPointer(event, false));
viewport.addEventListener("pointercancel", event => endPointer(event, true));
viewport.addEventListener("lostpointercapture", event => endPointer(event, true));
viewport.addEventListener("pointerleave", () => {
  if (!gesture) {
    pointerTile = null;
    pointerWorld = null;
    scheduleDraw();
  }
});

document.addEventListener("keydown", event => {
  if (event.defaultPrevented || gesture || event.target.closest?.("input, select, textarea, [contenteditable]")) return;
  const key = event.key.toLowerCase();
  if (tool === "polygon" && ["enter", "escape", "backspace"].includes(key)) {
    event.preventDefault();
    if (key === "enter") finishPolygon();
    else { if (key === "escape") polygon = []; else polygon.pop(); refreshPolygon(); }
    return;
  }
  if ((event.ctrlKey || event.metaKey) && key === "d" && tool === "select" && selection.length) {
    event.preventDefault();
    transformSelection("duplicate");
    return;
  }
  if ((event.ctrlKey || event.metaKey) && (key === "z" || key === "y")) {
    event.preventDefault();
    restoreHistory(key === "y" || event.shiftKey ? "redo" : "undo");
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (key === " " && (event.target === canvas || event.target === document.body)) {
    event.preventDefault();
    spaceHeld = true;
    viewport.classList.add("is-pan-ready");
  }
  const shortcuts = { p: "place", e: "erase", h: "pan", b: "rectangle", f: "flood", v: "select", i: "pick", d: "details", l: "light", t: "terrain", g: "scatter" };
  if (Object.hasOwn(shortcuts, key)) setTool(shortcuts[key], { reveal: true });
  if (key === "r") {
    if (tool === "select") transformSelection("rotate");
    else rotate();
  }
  if (key === "delete" && tool === "select") transformSelection("delete");
  if (key === "delete" && tool === "light") deleteLight();
  if (key === "escape" && tool === "select") setSelection([]);
  if (key === "escape" && tool === "light") {
    activeLight = -1;
    refreshSceneTools();
    scheduleDraw();
  }
  if (event.target !== canvas) return;
  const directions = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  const direction = directions[key];
  if (direction) {
    event.preventDefault();
    const { x, y, width, height } = project.bounds;
    const tile = pointerTile || { x: x - direction[0], y: y - direction[1] };
    pointerTile = { x: clamp(tile.x + direction[0], x, x + width - 1), y: clamp(tile.y + direction[1], y, y + height - 1) };
    scheduleDraw();
  }
  if (key === "enter" && pointerTile) tileAction(pointerTile);
});

function releaseSpace() {
  spaceHeld = false;
  viewport.classList.remove("is-pan-ready");
}
window.addEventListener("keyup", event => { if (event.key === " ") releaseSpace(); });
window.addEventListener("blur", releaseSpace);
window.addEventListener("beforeunload", event => {
  if (project !== savedProject) {
    event.preventDefault();
    event.returnValue = "";
  }
});

get("new-project").addEventListener("click", () => {
  if (!mayReplace()) return;
  replaceProject(newProject(integerField(get("map-height")), integerField(get("map-width"))), "battlemap");
  status("Nuova mappa.");
});
get("open-project").addEventListener("click", () => localInput.click());
localInput.addEventListener("change", () => {
  const file = localInput.files[0];
  localInput.value = "";
  openProject(file);
});
get("save-project").addEventListener("click", saveProject);
get("export-png").addEventListener("click", () => exportPng());
get("send-printer").addEventListener("click", () => exportPng(true));

for (const field of [assetScale, selectionScale]) {
  field.append(...DRAW_SCALES.map(scale => new Option(`${scale}%`, scale)));
}
assetScale.value = 100;
selectionScale.prepend(new Option("Valori misti", ""));
selectionScale.options[0].disabled = true;
get("detail-kind").append(...Object.entries(DETAILS).map(([kind, detail]) => new Option(detail.label, kind)));
refreshStamps();
refresh();
let fitted = false;
new ResizeObserver(() => {
  if (!fitted && viewport.clientWidth && viewport.clientHeight) {
    fit();
    fitted = true;
  } else scheduleDraw();
}).observe(viewport);
connectCatalog(selectAsset).then(index => {
  if (!index) return;
  catalog = index;
  variants = catalog.variants;
  const missing = missingAssets();
  if (missing) status(`${missing} asset del progetto non disponibili nella libreria locale.`, true);
  scheduleDraw();
});
