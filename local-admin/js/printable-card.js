(() => {
  const { formatCost } = window.LetherelShared;
  const TYPE_LABELS = {
    equipaggiamento: "Equipaggiamento",
    risorsa: "Risorse",
    creatura: "Creatura",
    incantesimo: "Incantesimo"
  };

  function node(tag, className = "", text = "") {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== "") element.textContent = text;
    return element;
  }

  function appendFormattedText(parent, text) {
    const source = String(text || "");
    const bold = /\*\*(.+?)\*\*/g;
    let position = 0;
    let match;
    while ((match = bold.exec(source))) {
      if (match.index > position) parent.append(document.createTextNode(source.slice(position, match.index)));
      parent.append(node("strong", "", match[1]));
      position = bold.lastIndex;
    }
    if (position < source.length) parent.append(document.createTextNode(source.slice(position)));
  }

  function addParagraphs(parent, text, className = "") {
    String(text || "").split(/\n+/).map(line => line.trim()).filter(Boolean).forEach(line => {
      const paragraph = node("p", className);
      appendFormattedText(paragraph, line);
      parent.append(paragraph);
    });
  }

  function addSection(body, title, text) {
    if (!String(text || "").trim()) return;
    const section = node("section", "print-card-section");
    section.append(node("h3", "", title));
    addParagraphs(section, text);
    body.append(section);
  }

  function addInlineSection(body, title, text) {
    if (!String(text || "").trim()) return;
    const paragraph = node("p", "print-card-inline");
    const strong = node("strong", "", `${title}. `);
    paragraph.append(strong);
    appendFormattedText(paragraph, text.trim());
    body.append(paragraph);
  }

  function addFacts(card, facts) {
    const visible = facts.filter(([, value]) => String(value || "").trim());
    if (!visible.length) return;
    const grid = node("div", `print-card-facts facts-${visible.length}`);
    visible.forEach(([label, value]) => {
      const cell = node("div", "print-card-fact");
      cell.append(node("strong", "", label), node("span", "", value));
      grid.append(cell);
    });
    card.append(grid);
  }

  function addFooter(card, left, right) {
    const footer = node("footer", "print-card-footer");
    footer.append(node("strong", "", left || ""), node("span", "", right || ""));
    card.append(footer);
  }

  function renderCard(data = {}) {
    const type = TYPE_LABELS[data.type] ? data.type : "equipaggiamento";
    const card = node("article", `print-card print-card-${type}`);
    const requestedSize = Number(data.textSize);
    const textSize = Number.isFinite(requestedSize) && requestedSize >= 7 && requestedSize <= 12 ? requestedSize : 8;
    card.style.setProperty("--print-card-body-size", `${textSize}px`);
    const header = node("header", "print-card-header");
    const title = node("h2", "print-card-title", data.name || "Nuova carta");
    if (String(data.name || "").length > 25) title.classList.add("long-name");
    if (String(data.name || "").length > 38) title.classList.add("very-long-name");
    header.append(title);
    if (type === "incantesimo" && String(data.level ?? "").trim()) {
      const level = node("span", "print-card-level");
      level.append(node("span", "", data.level));
      header.append(level);
    }
    card.append(header);

    const body = node("div", "print-card-body");
    if (type === "equipaggiamento") {
      addFacts(card, [["DANNI", [data.damage, data.damageType].filter(Boolean).join(" ")], ["GITTATA", data.range], ["MAESTRIA", data.mastery], ["COSTO", formatCost(data.cost)]]);
      addParagraphs(body, data.description);
      addSection(body, "Proprietà", data.properties);
      addFooter(card, data.category, [data.rarity, data.weight].filter(Boolean).join(" · "));
    } else if (type === "risorsa") {
      addFacts(card, [["DURATA", data.duration], ["AZIONE", data.castingTime], ["COSTO", formatCost(data.cost)]]);
      addParagraphs(body, data.description);
      addSection(body, "Usi ed effetti", data.properties);
      addFooter(card, data.category || "Risorsa", [data.rarity, data.weight].filter(Boolean).join(" · "));
    } else if (type === "creatura") {
      addFacts(card, [["CA", data.ac], ["PF", data.hp], ["VELOCITÀ", data.speed], ["INIZIATIVA", data.initiative], ["BC", data.proficiency]]);
      const abilityGrid = node("div", "print-card-abilities");
      ["FOR", "DES", "COS", "INT", "SAG", "CAR"].forEach(code => {
        const score = data[`${code}-score`];
        const modifier = data[`${code}-mod`];
        const save = data[`${code}-save`];
        if (!score && !modifier && !save) return;
        const cell = node("div", "print-card-ability");
        cell.append(node("strong", "", code), node("b", "", score || "—"), node("small", "", `${modifier || "—"} | ${save || "—"}`));
        abilityGrid.append(cell);
      });
      if (abilityGrid.childElementCount) card.append(abilityGrid);
      addInlineSection(body, "Abilità", data.skills);
      addInlineSection(body, "Sensi", data.senses);
      addSection(body, "Tratti", data.traits);
      addSection(body, "Azioni", data.actions);
      addSection(body, "Bottino", data.loot);
      addFooter(card, data.creatureType, [data.alignment, data.challenge ? `GS ${data.challenge}` : ""].filter(Boolean).join(" · "));
    } else {
      addFacts(card, [["GITTATA", data.range], ["COMPONENTI", data.components], ["DURATA", data.duration], ["TEMPO DI LANCIO", data.castingTime]]);
      addParagraphs(body, data.description);
      if (String(data.material || "").trim()) body.append(node("p", "print-card-material", `Materiale: ${data.material.trim()}`));
      addFooter(card, data.school, data.classes);
    }
    card.insertBefore(body, card.querySelector(".print-card-footer"));
    return card;
  }

  window.LetherelPrintableCard = { TYPE_LABELS, node, renderCard };
})();
