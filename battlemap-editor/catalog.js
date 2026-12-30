const PAGE_SIZE = 48;
const collator = new Intl.Collator("it", { numeric: true, sensitivity: "base" });
const get = id => document.getElementById(id);
const searchKey = value => value.toLocaleLowerCase("it").normalize("NFD").replace(/\p{M}/gu, "");

function option(value, label) {
  return new Option(label, value);
}

function preview(variant) {
  const outer = document.createElement("span");
  outer.className = "asset-preview";
  const frame = document.createElement("span");
  frame.className = "preview-frame";
  const [x, y, w, h] = variant.crop;
  const aspect = variant.aspect * w / h;
  frame.style.aspectRatio = aspect;
  frame.style.width = `min(100%, ${50 * aspect}px)`;
  frame.style.maxHeight = "100%";
  const image = new Image();
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.style.width = `${100 / w}%`;
  image.style.height = `${100 / h}%`;
  image.style.left = `${-100 * x / w}%`;
  image.style.top = `${-100 * y / h}%`;
  image.src = variant.url;
  frame.append(image);
  outer.append(frame);
  return outer;
}

function imageButton(variant, label, active, className) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.title = label;
  button.setAttribute("aria-pressed", active);
  const caption = document.createElement("span");
  caption.textContent = label;
  button.append(preview(variant), caption);
  return button;
}

export async function connectCatalog(onSelect) {
  const grid = get("asset-grid");
  let catalog;
  try {
    const response = await fetch("../api/battlemap-assets", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    catalog = await response.json();
    if (!Array.isArray(catalog.families) || !Array.isArray(catalog.sources)) throw new Error("Formato non valido");
  } catch {
    grid.textContent = "Catalogo non disponibile. Chiudi il vecchio server, riapri Avvia-LetherelWorld.bat e ricarica.";
    grid.setAttribute("aria-busy", "false");
    return null;
  }
  const sources = new Map(catalog.sources.map(source => [source.id, source]));
  const sourceOrder = new Map(catalog.sources.map((source, index) => [source.id, index]));
  const families = catalog.families.sort((a, b) => sourceOrder.get(a.source) - sourceOrder.get(b.source)
    || collator.compare(a.name, b.name));
  const search = get("asset-search");
  const sourceFilter = get("asset-source");
  const categoryFilter = get("asset-category");
  const more = get("more-assets");
  const categoryNames = [...new Set(families.map(family => family.category))].sort(collator.compare);
  sourceFilter.append(...catalog.sources.map(source => option(source.id, source.name)));
  categoryFilter.append(...categoryNames.map(name => option(name, name)));

  const credits = get("credit-list");
  for (const source of catalog.sources) {
    if (!source.credits) continue;
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = source.credits;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = source.name;
    item.append(link);
    credits.append(item);
  }
  get("credits").hidden = !credits.children.length;

  let current = null;
  let results = [];
  let shown = 0;
  let group = null;
  let body;

  function appendPage() {
    const next = results.slice(shown, shown + PAGE_SIZE);
    for (const family of next) {
      if (group !== family.source) {
        group = family.source;
        const section = document.createElement("section");
        section.className = "asset-source-group";
        const name = document.createElement("h3");
        name.textContent = sources.get(group)?.name || group;
        body = document.createElement("div");
        body.className = "asset-cards";
        section.append(name, body);
        grid.append(section);
      }
      const button = imageButton(family.variants[0], family.name, current === family.id, "asset-card");
      button.dataset.family = family.id;
      button.addEventListener("click", () => {
        markSelected(family);
        onSelect(family);
      });
      body.append(button);
    }
    shown += next.length;
    more.hidden = shown >= results.length;
  }

  function filter() {
    const words = searchKey(search.value.trim()).split(/\s+/);
    results = families.filter(family => {
      if (sourceFilter.value && family.source !== sourceFilter.value) return false;
      if (categoryFilter.value && family.category !== categoryFilter.value) return false;
      const key = searchKey(family.name);
      return words.every(word => key.includes(word));
    });
    get("asset-count").value = `${results.length} ${results.length === 1 ? "gruppo" : "gruppi"}`;
    grid.replaceChildren();
    shown = 0;
    group = null;
    if (results.length) appendPage();
    else {
      const empty = document.createElement("p");
      empty.textContent = "Nessun asset trovato.";
      grid.append(empty);
      more.hidden = true;
    }
    grid.scrollTop = 0;
  }

  function markSelected(family) {
    current = family.id;
    for (const button of grid.querySelectorAll(".asset-card")) {
      button.setAttribute("aria-pressed", button.dataset.family === current);
    }
  }

  search.addEventListener("input", filter);
  sourceFilter.addEventListener("change", filter);
  categoryFilter.addEventListener("change", filter);
  more.addEventListener("click", () => {
    const previousCount = shown;
    appendPage();
    const firstNewCard = grid.querySelectorAll(".asset-card")[previousCount];
    firstNewCard?.focus();
  });
  filter();
  grid.setAttribute("aria-busy", "false");
  return {
    variants: new Map(families.flatMap(family => family.variants.map(variant => [variant.id, variant]))),
    byAsset: new Map(families.flatMap(family => family.variants.map(variant => [variant.id, family]))),
    markSelected,
  };
}

export function showVariants(family, onSelect, baseline = family.variants[0]) {
  const container = get("variant-list");
  get("asset-name").textContent = family.name;
  container.replaceChildren(...family.variants.map(variant => {
    const label = family.variants.length === 1 ? "Anteprima" : variant.label;
    const button = imageButton(variant, label, variant.id === baseline.id, "variant-card");
    button.addEventListener("click", () => {
      container.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      onSelect(variant);
    });
    return button;
  }));
}
