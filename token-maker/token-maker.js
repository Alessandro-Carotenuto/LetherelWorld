(() => {
  const element = id => document.getElementById(id);
  const portrait = element("portrait");
  const portraitFile = element("portrait-file");
  const tokenFiles = element("token-files");
  const zoom = element("zoom");
  const border = element("border");
  const shape = element("shape");
  const vertices = element("vertices");
  const printButton = element("print");
  const queue = element("queue");
  const preview = element("sheet-preview");
  const printPages = element("print-pages");
  const { a4Millimeters } = window.LetherelPrintUnits;
  document.documentElement.style.setProperty("--paper-ratio", `${a4Millimeters.width} / ${a4Millimeters.height}`);
  const size = portrait.width;
  const millimetersPerInch = 25.4;
  const tokenSizeInches = { tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 };
  const tokenSizeLabels = {
    tiny: "Minuscola · 0,5″", small: "Piccola · 1″", medium: "Media · 1″",
    large: "Grande · 2″", huge: "Enorme · 3″", gargantuan: "Mastodontica · 4″"
  };
  const printGap = 1.5;
  const standardPrintMargin = 8;
  const narrowPrintMargin = 3;
  const printTopPadding = 2;
  const miniRatio = 2.5;
  let sheetPages = [];
  let layoutBlocked = false;
  const entries = [];
  let source = null;
  let sourceName = "";
  let offsetX = 0;
  let offsetY = 0;
  let vertexCount = Number(vertices.value);
  let pageIndex = 0;
  let drag = null;
  let importing = false;
  let printing = false;
  let exporting = false;

  function printDimensions(entry) {
    const width = tokenSizeInches[entry.size] * millimetersPerInch * (1 + entry.scale / 100);
    return { width, height: width * (entry.mini ? miniRatio : 1) };
  }

  function sizeLabel(entry) {
    return `${entry.scale}% · ${printDimensions(entry).width.toLocaleString("it-IT", { maximumFractionDigits: 2 })} mm`;
  }

  function layoutSheets() {
    const fits = (entry, margin) => {
      const { width, height } = printDimensions(entry);
      return width <= a4Millimeters.width - 2 * margin
        && height <= a4Millimeters.height - 2 * margin - printTopPadding;
    };
    const printMargin = entries.some(entry => !fits(entry, standardPrintMargin))
      ? narrowPrintMargin : standardPrintMargin;
    const availableWidth = a4Millimeters.width - 2 * printMargin;
    const availableHeight = a4Millimeters.height - 2 * printMargin - printTopPadding;
    layoutBlocked = entries.some(entry => !fits(entry, printMargin));
    element("mini-size-warning").hidden = !layoutBlocked;
    const style = document.documentElement.style;
    style.setProperty("--grid-width", String(availableWidth));
    style.setProperty("--print-margin", String(printMargin));
    style.setProperty("--print-top-margin", String(printMargin + printTopPadding));
    element("print-page-style").textContent = `@page { size: A4 portrait; margin: ${printMargin}mm; }`;
    element("small-margin-note").hidden = printMargin === standardPrintMargin;
    sheetPages = [];
    if (layoutBlocked) return;
    let page = [], x = 0, y = 0, rowHeight = 0;
    const tokens = entries.flatMap(entry => Array(entry.copies).fill(entry));
    for (const entry of tokens) {
      const { width, height } = printDimensions(entry);
      if (x && x + width > availableWidth + 0.00001) {
        x = 0;
        y += rowHeight + printGap;
        rowHeight = 0;
      }
      if (y + height > availableHeight + 0.00001) {
        sheetPages.push(page);
        page = [];
        x = y = rowHeight = 0;
      }
      page.push({ entry, x, y, width, height });
      x += width + printGap;
      rowHeight = Math.max(rowHeight, height);
    }
    if (page.length) sheetPages.push(page);
  }

  function status(id, message) {
    element(id).textContent = message;
  }

  function baseName(name) {
    return name.replace(/\.[^.]+$/, "") || "token";
  }

  async function loadImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function tokenPath(radius, sides, form) {
    const path = new Path2D();
    if (form === "arch") {
      const halfWidth = radius * 0.7;
      const left = radius - halfWidth;
      const right = radius + halfWidth;
      const bottom = radius * 2;
      path.moveTo(left, bottom);
      path.lineTo(left, halfWidth);
      path.arc(radius, halfWidth, halfWidth, Math.PI, 2 * Math.PI);
      path.lineTo(right, bottom);
      path.closePath();
      return path;
    }
    if (!sides) {
      path.arc(radius, radius, radius, 0, 2 * Math.PI);
      return path;
    }
    for (let index = 0; index < sides; index++) {
      const angle = -Math.PI / 2 + index * 2 * Math.PI / sides;
      const x = radius + Math.cos(angle) * radius;
      const y = radius + Math.sin(angle) * radius;
      if (index === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
    path.closePath();
    return path;
  }

  function draw(canvas, image, { scale, x = 0, y = 0, rim = 0, sides = 0, form = "circle" }) {
    const context = canvas.getContext("2d");
    const center = canvas.width / 2;
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.save();
    const path = tokenPath(center, sides, form);
    context.clip(path);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, center - width / 2 + x, center - height / 2 + y, width, height);
    if (rim > 0) {
      context.lineWidth = rim * 2;
      context.strokeStyle = "#000";
      context.stroke(path);
    }
    context.restore();
  }

  function drawImportedToken(canvas, image) {
    if (image.naturalWidth === image.naturalHeight) {
      const context = canvas.getContext("2d");
      context.clearRect(0, 0, size, size);
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, size, size);
      // Square PNGs with transparent corners already have a cutout.
      const edge = size - 1;
      const corners = [[0, 0], [edge, 0], [0, edge], [edge, edge]];
      if (corners.every(([x, y]) => context.getImageData(x, y, 1, 1).data[3] === 0)) return;
    }
    draw(canvas, image, { scale: coverScale(image) });
  }

  function coverScale(image) {
    return size / Math.min(image.naturalWidth, image.naturalHeight);
  }

  function updatePortrait() {
    if (!source) return;
    const scale = coverScale(source) * Number(zoom.value);
    const limitX = Math.abs(source.naturalWidth * scale - size) / 2;
    const limitY = Math.abs(source.naturalHeight * scale - size) / 2;
    offsetX = Math.max(-limitX, Math.min(limitX, offsetX));
    offsetY = Math.max(-limitY, Math.min(limitY, offsetY));
    const sides = shape.value === "polygon" ? vertexCount : 0;
    draw(portrait, source, { scale, x: offsetX, y: offsetY, rim: Number(border.value), sides, form: shape.value });
    element("zoom-value").value = `${Math.round(Number(zoom.value) * 100)}%`;
    element("border-value").value = `${border.value} px`;
  }

  function resetCrop() {
    offsetX = 0;
    offsetY = 0;
    zoom.value = "1";
    updatePortrait();
  }

  function asPng(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("Impossibile creare il PNG."));
    }, "image/png"));
  }

  function addEntry(blob, name, arch = false) {
    entries.push({ name, url: URL.createObjectURL(blob), copies: 1, arch, mini: false, miniUrl: null, size: "medium", scale: 0 });
  }

  function tokenCount() {
    return entries.reduce((sum, entry) => sum + entry.copies, 0);
  }

  function makePaper(index) {
    const paper = document.createElement("div");
    paper.className = "paper";
    const grid = document.createElement("div");
    grid.className = "token-grid";
    const height = Math.max(0, ...(sheetPages[index] || []).map(item => item.y + item.height));
    grid.style.setProperty("--grid-height", String(height));
    for (const { entry, x, y, width, height } of sheetPages[index] || []) {
      const image = new Image();
      image.src = entry.mini ? entry.miniUrl : entry.url;
      image.alt = entry.name;
      for (const [key, value] of Object.entries({ x, y, width, height })) {
        image.style.setProperty(`--${key}-mm`, String(value));
      }
      grid.append(image);
    }
    paper.append(grid);
    return paper;
  }

  function updateSheet() {
    layoutSheets();
    const total = tokenCount();
    const pages = sheetPages.length;
    pageIndex = Math.max(0, Math.min(pageIndex, pages - 1));
    element("sheet-count").textContent = layoutBlocked ? `${total} token`
      : pages ? `${total} token · ${pages} ${pages === 1 ? "foglio" : "fogli"}` : "0 token";
    element("pagination").hidden = pages <= 1;
    element("page-number").textContent = `${pageIndex + 1} / ${pages}`;
    element("prev-page").disabled = pageIndex === 0;
    element("next-page").disabled = pageIndex >= pages - 1;
    printButton.disabled = !total || importing || printing || layoutBlocked;
    if (layoutBlocked) {
      const warning = document.createElement("p");
      warning.textContent = "Riduci la misura dei token che superano il foglio.";
      preview.replaceChildren(warning);
    } else if (total) preview.replaceChildren(makePaper(pageIndex));
    else {
      const empty = document.createElement("p");
      empty.textContent = "Aggiungi un token per vedere il foglio.";
      preview.replaceChildren(empty);
    }
  }

  function renderQueue() {
    queue.replaceChildren(...entries.map((entry, index) => {
      const row = document.createElement("li");
      row.className = "queue-row";
      const thumbnail = new Image();
      thumbnail.src = entry.url;
      thumbnail.alt = "";
      const name = document.createElement("span");
      name.className = "queue-name";
      name.textContent = entry.name;
      const copies = document.createElement("label");
      copies.className = "copies";
      copies.textContent = "Copie";
      const input = document.createElement("input");
      input.type = "number";
      input.min = "1";
      input.max = "999";
      input.step = "1";
      input.value = String(entry.copies);
      input.setAttribute("aria-label", `Copie di ${entry.name}`);
      input.addEventListener("change", () => {
        entry.copies = Math.min(999, Math.max(1, Math.round(input.valueAsNumber || 1)));
        input.value = String(entry.copies);
        updateSheet();
      });
      copies.append(input);
      const settings = document.createElement("div");
      settings.className = "token-settings";
      const sizeLabelElement = document.createElement("label");
      sizeLabelElement.textContent = "Taglia ";
      const sizeSelect = document.createElement("select");
      for (const [value, text] of Object.entries(tokenSizeLabels)) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        sizeSelect.append(option);
      }
      sizeSelect.value = entry.size;
      sizeSelect.setAttribute("aria-label", `Taglia di ${entry.name}`);
      sizeLabelElement.append(sizeSelect);
      const scaleLabel = document.createElement("label");
      scaleLabel.textContent = "Scala ";
      const scale = document.createElement("input");
      scale.type = "range";
      scale.min = "0";
      scale.max = "100";
      scale.step = "1";
      scale.value = String(entry.scale);
      scale.setAttribute("aria-label", `Aumento di stampa di ${entry.name}`);
      const output = document.createElement("output");
      output.textContent = sizeLabel(entry);
      const refreshSize = () => {
        entry.size = sizeSelect.value;
        entry.scale = Number(scale.value);
        output.textContent = sizeLabel(entry);
        scale.setAttribute("aria-valuetext", output.textContent);
        pageIndex = 0;
        updateSheet();
      };
      sizeSelect.addEventListener("change", refreshSize);
      scale.addEventListener("input", refreshSize);
      scaleLabel.append(scale, output);
      settings.append(sizeLabelElement, scaleLabel);
      if (entry.arch) {
        const label = document.createElement("label");
        label.className = "mini-toggle";
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.checked = entry.mini;
        toggle.addEventListener("change", async () => {
          toggle.disabled = true;
          try {
            if (toggle.checked && !entry.miniUrl) {
              const blob = await makeMini(entry.url);
              entry.miniUrl = URL.createObjectURL(blob);
            }
            entry.mini = toggle.checked;
            pageIndex = 0;
            updateSheet();
          } catch {
            toggle.checked = false;
            status("sheet-status", "Impossibile creare la sagoma Mini.");
          } finally {
            toggle.disabled = false;
          }
        });
        label.append(toggle, document.createTextNode("Mini"));
        row.append(label);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Rimuovi";
      remove.setAttribute("aria-label", `Rimuovi ${entry.name}`);
      remove.addEventListener("click", () => {
        entries.splice(index, 1);
        renderQueue();
        updateSheet();
        URL.revokeObjectURL(entry.url);
        if (entry.miniUrl) URL.revokeObjectURL(entry.miniUrl);
      });
      row.append(thumbnail, name, copies, remove, settings);
      return row;
    }));
    updateSheet();
  }

  async function makeMini(url) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size * miniRatio;
    const ctx = canvas.getContext("2d");
    ctx.scale(size, size);
    const tab = 0, join = 1, r = 0.35, half = 0.12;
    const angle = Math.acos(half / r);
    const cap = r - Math.sqrt(r * r - half * half);
    ctx.beginPath();
    ctx.moveTo(0.15, tab);
    ctx.lineTo(0.85, tab);
    ctx.lineTo(0.85, join - r);
    ctx.arc(0.5, join - r, r, 0, angle);
    ctx.lineTo(0.5 + half, join + cap);
    ctx.arc(0.5, join + r, r, -angle, 0);
    ctx.lineTo(0.85, join + 1.5);
    ctx.lineTo(0.15, join + 1.5);
    ctx.lineTo(0.15, join + r);
    ctx.arc(0.5, join + r, r, Math.PI, Math.PI + angle);
    ctx.lineTo(0.5 - half, join - cap);
    ctx.arc(0.5, join - r, r, Math.PI - angle, Math.PI);
    ctx.lineTo(0.15, tab);
    ctx.closePath();
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.translate(0, join);
    ctx.scale(1, -1);
    ctx.drawImage(image, 0, 0, 1, 1);
    ctx.restore();
    ctx.save();
    ctx.drawImage(image, 0, join, 1, 1);
    ctx.restore();
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 0.005;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0.38, join); ctx.lineTo(0.62, join);
    ctx.moveTo(0.15, join + 1); ctx.lineTo(0.85, join + 1);
    ctx.setLineDash([0.025, 0.018]);
    ctx.stroke();
    ctx.setLineDash([]);
    return asPng(canvas);
  }

  portraitFile.addEventListener("change", async () => {
    const file = portraitFile.files[0];
    portraitFile.value = "";
    if (!file) return;
    portraitFile.disabled = true;
    element("crop-settings").disabled = true;
    try {
      source = await loadImage(file);
      sourceName = baseName(file.name);
      resetCrop();
      portrait.hidden = false;
      element("portrait-empty").hidden = true;
      status("editor-status", "Trascina l’immagine per regolare l’inquadratura.");
    } catch {
      status("editor-status", "Impossibile leggere l’immagine selezionata.");
    } finally {
      portraitFile.disabled = false;
      element("crop-settings").disabled = !source || exporting;
    }
  });

  portrait.addEventListener("pointerdown", event => {
    if (drag || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    portrait.setPointerCapture(event.pointerId);
  });
  portrait.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const ratio = size / portrait.getBoundingClientRect().width;
    offsetX += (event.clientX - drag.x) * ratio;
    offsetY += (event.clientY - drag.y) * ratio;
    drag.x = event.clientX;
    drag.y = event.clientY;
    updatePortrait();
  });
  portrait.addEventListener("lostpointercapture", event => {
    if (drag?.id === event.pointerId) drag = null;
  });
  portrait.addEventListener("keydown", event => {
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 16 : 4;
    offsetX += direction[0] * step;
    offsetY += direction[1] * step;
    updatePortrait();
  });
  zoom.addEventListener("input", updatePortrait);
  border.addEventListener("input", updatePortrait);
  shape.addEventListener("change", () => {
    element("vertices-field").hidden = shape.value !== "polygon";
    updatePortrait();
  });
  vertices.addEventListener("input", () => {
    if (vertices.value && vertices.validity.valid) {
      vertexCount = vertices.valueAsNumber;
      updatePortrait();
    }
  });
  vertices.addEventListener("change", () => {
    const value = vertices.valueAsNumber;
    if (Number.isFinite(value)) {
      vertexCount = Math.max(Number(vertices.min), Math.min(Number(vertices.max), Math.round(value)));
    }
    vertices.value = String(vertexCount);
    updatePortrait();
  });
  element("reset-crop").addEventListener("click", resetCrop);

  async function exportPortrait(addToSheet) {
    if (!source || exporting) return;
    exporting = true;
    element("crop-settings").disabled = true;
    const name = `${sourceName}-token`;
    try {
      const blob = await asPng(portrait);
      if (addToSheet) {
        addEntry(blob, name, shape.value === "arch");
        pageIndex = Number.MAX_SAFE_INTEGER;
        renderQueue();
        status("editor-status", "Token aggiunto al foglio.");
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${name}.png`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        status("editor-status", "PNG pronto da scaricare.");
      }
    } catch (error) {
      status("editor-status", error.message);
    } finally {
      exporting = false;
      element("crop-settings").disabled = portraitFile.disabled;
    }
  }

  element("save-token").addEventListener("click", () => exportPortrait(false));
  element("add-token").addEventListener("click", () => exportPortrait(true));

  tokenFiles.addEventListener("change", async () => {
    const files = [...tokenFiles.files];
    tokenFiles.value = "";
    if (!files.length) return;
    tokenFiles.disabled = importing = true;
    updateSheet();
    status("sheet-status", "Caricamento dei token…");
    const scratch = document.createElement("canvas");
    scratch.width = scratch.height = size;
    let added = 0;
    for (const file of files) {
      try {
        const image = await loadImage(file);
        drawImportedToken(scratch, image);
        addEntry(await asPng(scratch), baseName(file.name));
        added++;
      } catch {
        // Continue importing the other selected files.
      }
    }
    tokenFiles.disabled = importing = false;
    if (added) pageIndex = Number.MAX_SAFE_INTEGER;
    renderQueue();
    const skipped = files.length - added;
    status("sheet-status", `Token aggiunti: ${added}.${skipped ? ` File non leggibili: ${skipped}.` : ""}`);
  });

  element("prev-page").addEventListener("click", () => { pageIndex--; updateSheet(); });
  element("next-page").addEventListener("click", () => { pageIndex++; updateSheet(); });

  function preparePrintPages() {
    const pages = sheetPages.length;
    printPages.replaceChildren(...Array.from({ length: pages }, (_, index) => makePaper(index)));
  }

  window.addEventListener("beforeprint", () => {
    if (!printing) preparePrintPages();
  });
  window.addEventListener("afterprint", () => { printPages.replaceChildren(); });

  printButton.addEventListener("click", async () => {
    if (printing || importing || !entries.length || layoutBlocked) return;
    printing = true;
    printButton.disabled = true;
    try {
      preparePrintPages();
      const images = new Map([...printPages.querySelectorAll("img")].map(image => [image.src, image]));
      await Promise.all([...images.values()].map(image => image.decode()));
      window.print();
    } catch {
      status("sheet-status", "Impossibile preparare i fogli di stampa.");
    } finally {
      printing = false;
      printButton.disabled = importing || !entries.length || layoutBlocked;
    }
  });

  updateSheet();
})();
