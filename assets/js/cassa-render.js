(() => {
  const { escapeHtml, formatCost } = window.LetherelShared;
  let cassaFrameTemplate = "";
  const CASSA_BASE_SATURATION = .66;

  function cassaText(value) {
    return escapeHtml(String(value || "")).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  }

  function cassaParagraphs(value) {
    return String(value || "").split(/\r?\n+/).map(line => line.trim()).filter(Boolean)
      .map(line => `<p>${cassaText(line)}</p>`).join("");
  }

  function cassaAccentColor(color) {
    const source = color.toLocaleLowerCase("it") === "#a92e35" ? "#b77479" : color;
    const red = parseInt(source.slice(1, 3), 16) / 255;
    const green = parseInt(source.slice(3, 5), 16) / 255;
    const blue = parseInt(source.slice(5, 7), 16) / 255;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const delta = max - min;
    const lightness = (max + min) / 2;
    if (!delta) return source;
    let hue;
    if (max === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (max === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
    if (hue < 0) hue += 360;
    const chroma = (1 - Math.abs(2 * lightness - 1)) * CASSA_BASE_SATURATION;
    const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
    const match = lightness - chroma / 2;
    let values;
    if (hue < 60) values = [chroma, x, 0];
    else if (hue < 120) values = [x, chroma, 0];
    else if (hue < 180) values = [0, chroma, x];
    else if (hue < 240) values = [0, x, chroma];
    else if (hue < 300) values = [x, 0, chroma];
    else values = [chroma, 0, x];
    return `#${values.map(value => Math.round((value + match) * 255).toString(16).padStart(2, "0")).join("")}`;
  }

  function cassaFrameStyle(color, originalColor = color) {
    if (!cassaFrameTemplate) return 'url("./media/sito/interfaccia/card-frame.svg")';
    const opacity = originalColor.toLocaleLowerCase("it") === "#a92e35" ? "0.53" : "1";
    const svg = cassaFrameTemplate.replace(/#d9bf78/gi, color).replace(/#CASSA_ACCENT/g, color)
      .replace(/<g stroke=/, `<g opacity="${opacity}" stroke=`);
    return `url('data:image/svg+xml,${encodeURIComponent(svg)}')`;
  }
  function renderCassaItem(item, { showOwner = true, useSiteFrame = false } = {}) {
    const data = item.data || {};
    const resource = data.type === "risorsa";
    const color = /^#[\da-f]{6}$/i.test(String(item.color || "")) ? item.color : "#78916e";
    const accent = useSiteFrame ? "var(--gold)" : cassaAccentColor(color);
    const frame = useSiteFrame ? "var(--card-frame-image)" : cassaFrameStyle(accent, color);
    const defaults = resource ? [] : [
      ["DANNI", [data.damage, data.damageType].filter(Boolean).join(" ")],
      ["GITTATA", data.range]
    ];
    const facts = (Array.isArray(data.cardFacts)
      ? data.cardFacts.map(fact => [String(fact?.label ?? "").trim(), String(fact?.value ?? "").trim()])
      : defaults
    ).filter(([label, value]) => label && String(value ?? "").trim() && String(value).trim() !== "-"
      && (!resource || !/^(danni|gittata|portata|maestria)$/i.test(label))).slice(0, 2);
    if (resource) {
      for (const [label, raw] of [["DURATA", data.duration], ["AZIONE", data.castingTime]]) {
        const value = String(raw ?? "").trim();
        if (!value) continue;
        const index = facts.findIndex(([factLabel]) => factLabel.toUpperCase() === label);
        if (index >= 0) facts[index] = [label, value];
        else facts.push([label, value]);
      }
    }
    const cost = formatCost(data.cost);
    if (cost) {
      const index = facts.findIndex(([label]) => label.toLocaleUpperCase("it") === "COSTO");
      if (index >= 0) facts[index] = ["COSTO", cost];
      else facts.push(["COSTO", cost]);
    }
    const meta = facts.length ? `<div class="cassa-item-meta facts-${facts.length}">${facts.map(([label, value]) =>
      `<div><strong>${escapeHtml(label)}</strong><span>${escapeHtml(String(value))}</span></div>`
    ).join("")}</div>` : "";
    const owner = showOwner ? `<div class="cassa-item-owner"><strong>Proprietario:</strong><span>${escapeHtml(String(item.owner || "Non indicato"))}</span></div>` : "";
    const mastery = !resource && data.mastery ? `<p><strong>Maestria:</strong> ${cassaText(data.mastery)}</p>` : "";
    return `<article class="cassa-item-card" style="--cassa-accent:${accent};--cassa-frame:${frame}">
      <header class="cassa-item-header"><h3>${escapeHtml(String(data.name || "Oggetto senza nome"))}</h3></header>
      ${meta}
      <div class="cassa-item-body">${cassaParagraphs(data.description)}${mastery}${cassaParagraphs(data.properties)}</div>
      ${owner}
      <footer class="cassa-item-footer"><strong>${escapeHtml(String(data.category || (resource ? "Risorsa" : "Equipaggiamento")))}</strong><span>${escapeHtml([data.rarity, data.weight].filter(Boolean).join(" · "))}</span></footer>
    </article>`;
  }
  function renderCassaPage(items){const cards=items.map(item=>renderCassaItem(item)).join("");return `<section class="page-intro"><div class="eyebrow">Distretto Rovere</div><h1 class="page-title">Cassa Distretto</h1><p class="page-lede">La Cassa è il magazzino del distretto per gli oggetti che PG e giocatori scelgono di condividere. Un oggetto magico trovato da un PG può restare a disposizione dei personaggi futuri del suo giocatore; il giocatore può anche prestarlo a chiunque glielo chieda, se dà il permesso. Anche gli NPC possono lasciare oggetti in Cassa: questi si prendono in prestito solo con il permesso del proprietario.</p></section><div class="section-heading"><div><h2>Oggetti in cassa</h2></div></div><div class="cassa-card-grid">${cards||'<p class="empty-state">Nessun oggetto in cassa.</p>'}</div>`;}

  function setFrameTemplate(template) {
    cassaFrameTemplate = template;
  }

  window.LetherelCassa = { renderCassaItem, renderCassaPage, setFrameTemplate };
})();
