function createPlayerHeadshotEditor() {
  const dialog = document.getElementById("player-headshot-dialog");
  const heading = document.getElementById("player-headshot-title");
  const canvas = document.getElementById("player-headshot-canvas");
  const fileInput = document.getElementById("player-headshot-file");
  const zoom = document.getElementById("player-headshot-zoom");
  const message = document.getElementById("player-headshot-message");
  const save = document.getElementById("player-headshot-save");
  const cancel = document.getElementById("player-headshot-cancel");
  const ctx = canvas.getContext("2d");
  const size = canvas.width;
  let image, offsetX, offsetY, drag, saveCrop;
  let revision = 0;
  let saving = false;

  function draw() {
    ctx.clearRect(0, 0, size, size);
    if (!image) return;
    const scale = size / Math.min(image.naturalWidth, image.naturalHeight) * Number(zoom.value);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    const limitX = (width - size) / 2;
    const limitY = (height - size) / 2;
    offsetX = Math.max(-limitX, Math.min(limitX, offsetX));
    offsetY = Math.max(-limitY, Math.min(limitY, offsetY));
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (size - width) / 2 + offsetX, (size - height) / 2 + offsetY, width, height);
  }

  async function loadImage(readFile) {
    const ticket = ++revision;
    save.disabled = true;
    message.textContent = "";
    let url;
    try {
      url = URL.createObjectURL(await readFile());
      const next = new Image();
      next.src = url;
      await next.decode();
      if (ticket !== revision) return;
      image = next;
      zoom.value = "1";
      offsetX = offsetY = 0;
      zoom.disabled = false;
      draw();
    } catch (error) {
      if (ticket === revision) message.textContent = `Immagine non caricata. Scegline un’altra. ${error.message}`;
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (ticket === revision) save.disabled = !image;
    }
  }

  function open(card, onSave) {
    heading.textContent = `Headshot di ${card.nome}`;
    saveCrop = onSave;
    image = null;
    zoom.disabled = save.disabled = true;
    zoom.value = "1";
    message.textContent = "";
    fileInput.value = "";
    draw();
    dialog.showModal();
    const source = window.LetherelPlayerDirectory.imagePath(card.immagine);
    if (source) loadImage(() => LocalRepository.readFile(decodeURIComponent(source.slice(2))));
  }

  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (file) loadImage(() => file);
  });
  zoom.addEventListener("input", draw);
  canvas.addEventListener("pointerdown", event => {
    if (!image || event.button !== 0 || drag) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, offsetX, offsetY };
  });
  window.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const ratio = size / canvas.getBoundingClientRect().width;
    offsetX = drag.offsetX + (event.clientX - drag.x) * ratio;
    offsetY = drag.offsetY + (event.clientY - drag.y) * ratio;
    draw();
  });
  window.addEventListener("pointerup", event => { if (drag?.id === event.pointerId) drag = null; });
  canvas.addEventListener("lostpointercapture", () => { drag = null; });
  canvas.addEventListener("keydown", event => {
    const offsets = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] };
    if (!image || !Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    const [x, y] = offsets[event.key];
    offsetX += x;
    offsetY += y;
    draw();
  });
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
  dialog.addEventListener("close", () => { revision++; image = null; drag = null; });
  save.addEventListener("click", async () => {
    if (!image || saving) return;
    saving = true;
    save.disabled = cancel.disabled = fileInput.disabled = true;
    try {
      await saveCrop(canvas.toDataURL("image/webp", .9));
      dialog.close();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      saving = false;
      cancel.disabled = fileInput.disabled = false;
      save.disabled = !image;
    }
  });
  return { open };
}
