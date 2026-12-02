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
  const perPage = 88;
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

  function tokenPath(radius, sides) {
    const path = new Path2D();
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

  function draw(canvas, image, { scale, x = 0, y = 0, rim = 0, sides = 0 }) {
    const context = canvas.getContext("2d");
    const center = canvas.width / 2;
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.save();
    const path = tokenPath(center, sides);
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
    draw(portrait, source, { scale, x: offsetX, y: offsetY, rim: Number(border.value), sides });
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

  function addEntry(blob, name) {
    entries.push({ name, url: URL.createObjectURL(blob), copies: 1 });
  }

  function tokenCount() {
    return entries.reduce((sum, entry) => sum + entry.copies, 0);
  }

  function makePaper(index) {
    const paper = document.createElement("div");
    paper.className = "paper";
    const grid = document.createElement("div");
    grid.className = "token-grid";
    let remaining = perPage;
    let skip = index * perPage;
    for (const entry of entries) {
      const count = Math.min(remaining, Math.max(0, entry.copies - skip));
      skip = Math.max(0, skip - entry.copies);
      for (let copy = 0; copy < count; copy++) {
        const image = new Image();
        image.src = entry.url;
        image.alt = entry.name;
        grid.append(image);
      }
      remaining -= count;
      if (!remaining) break;
    }
    paper.append(grid);
    return paper;
  }

  function updateSheet() {
    const total = tokenCount();
    const pages = Math.ceil(total / perPage);
    pageIndex = Math.max(0, Math.min(pageIndex, pages - 1));
    element("sheet-count").textContent = pages
      ? `${total} token · ${pages} ${pages === 1 ? "foglio" : "fogli"}` : "0 token";
    element("pagination").hidden = pages <= 1;
    element("page-number").textContent = `${pageIndex + 1} / ${pages}`;
    element("prev-page").disabled = pageIndex === 0;
    element("next-page").disabled = pageIndex >= pages - 1;
    printButton.disabled = !total || importing || printing;
    if (total) preview.replaceChildren(makePaper(pageIndex));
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
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Rimuovi";
      remove.setAttribute("aria-label", `Rimuovi ${entry.name}`);
      remove.addEventListener("click", () => {
        entries.splice(index, 1);
        renderQueue();
        updateSheet();
        URL.revokeObjectURL(entry.url);
      });
      row.append(thumbnail, name, copies, remove);
      return row;
    }));
    updateSheet();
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
        addEntry(blob, name);
        pageIndex = Math.ceil(tokenCount() / perPage) - 1;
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
    if (added) pageIndex = Math.ceil(tokenCount() / perPage) - 1;
    renderQueue();
    const skipped = files.length - added;
    status("sheet-status", `Token aggiunti: ${added}.${skipped ? ` File non leggibili: ${skipped}.` : ""}`);
  });

  element("prev-page").addEventListener("click", () => { pageIndex--; updateSheet(); });
  element("next-page").addEventListener("click", () => { pageIndex++; updateSheet(); });

  function preparePrintPages() {
    const pages = Math.ceil(tokenCount() / perPage);
    printPages.replaceChildren(...Array.from({ length: pages }, (_, index) => makePaper(index)));
  }

  window.addEventListener("beforeprint", () => {
    if (!printing) preparePrintPages();
  });
  window.addEventListener("afterprint", () => { printPages.replaceChildren(); });

  printButton.addEventListener("click", async () => {
    if (printing || importing || !entries.length) return;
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
      printButton.disabled = importing || !entries.length;
    }
  });
})();
