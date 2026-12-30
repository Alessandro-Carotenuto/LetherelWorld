const { escapeHtml, fetchJson, loadJson } = window.LetherelShared;
const { collect: collectCharacterMissions, assignmentIds: characterMissionIds } = window.LetherelCharacterMissions;
const { ContentCatalog, isVisible, isItemPreset, itemPresetData } = window.LetherelContent;
const interactiveMap = window.LetherelInteractiveMap;
const playerDirectory = window.LetherelPlayerDirectory;
const contentCatalog = new ContentCatalog(path => fetchJson("./" + path));
const districts=["Distretto Rovere","Distretto Avorio","Distretto Berillo","Distretto Corniola","Distretto del Destino","Distretto delle Evocazioni","Distretto di Ferro","Distretto delle Giostre","Distretto Hex","Distretto Idra","Distretto Jinn","Distretto di Kalite","Distretto Lapislazzuli","Distretto del Marmo","Distretto delle Nymphae","Distretto d'Oro","Distretto di Platino","Distretto di Quarzo","Distretto Serrato","Distretto delle Tombe","Distretto Unicorno","Distretto di Vetro","Distretto dei Warlock","Distretto Xanto","Distretto Yucca","Distretto Zaffiro"];
let roster={};
let rosterReady=false;
let calendarData={title:"Calendario",intro:[],currentLabel:"Tempo attuale",timeline:[]};let playerProfiles=[];let playerProfileAnchors=new Map();let cassaItems=[];let adventureData={district:"Distretto Rovere",title:"Avventure",adventures:[]};
const houses=window.casateContent||[];
const games=[
 {name:"SCUDI",about:"Gioco di agilità, destrezza, equilibrio e a volte, favoritismi. Quando SCUDI viene chiamato, tutti rispondono.",rules:[["Giocatori","Tipicamente 10 o 16. Minimo 8: 2 contendenti, gli altri reggono gli scudi."],["Avanzare","Si dichiara quanti scudi attraversare. Ogni passo richiede un tiro di Acrobazia."],["Equilibrio","Si può rinunciare ad avanzare per recuperare equilibrio."]]},{name:"OCCHIELLO",about:"Un anello solido di legno viene tirato davanti al bersaglio. L'altro giocatore deve colpire attraverso l'occhiello.",rules:[["Tiro","L'occhiello viene lanciato davanti al bersaglio."],["Arma","Il tiratore non inizia preparato: deve impugnare l'arma quando parte il tiro."],["Bersaglio","Un tiro oltre il 25 può colpire e rompere l'occhiello."]]},{name:"POLLOSAURO",about:"Competizione a chi mangia più pollo e patate.",rules:[["Round","A ogni round si mangia o si beve."],["Confronto","I tiri dei partecipanti sono contrapposti."],["Vittoria","Vince chi mangia di più senza cedere."]]},{name:"STECCHIZZI",about:"Gioco di destrezza con stecchini.",rules:[]},{name:"25",about:"Ogni giocatore prova ad avvicinarsi a 25 senza superarlo.",rules:[["Partenza","2d12."],["Turno","Aggiungi 1d12 o fermati."],["Oltre 25","La mano è persa."]]}
];
const pages={
  confraternita:{label:"La Confraternita",render:()=>`<section class="hero"><div class="hero-content"><div class="eyebrow">Il Nido · Anno 271 dr</div><h1>La <span>Confraternita</span></h1></div></section><article class="lore-copy">${window.confraternitaContent||""}</article>`},
 bacheca:{label:"Bacheca",render:()=>window.LetherelBacheca.loadingMarkup()}, distretti:{label:"Distretti",render:()=>`
 <section class="page-intro"><div class="eyebrow">La Confraternita</div><h1 class="page-title">Distretti</h1><p class="page-lede">La Confraternita ha centinaia di migliaia di affiliati. I circa 2.500 membri effettivi sono divisi in 50 distretti, ciascuno guidato da un coordinatore. A Nest si trovano 26 distretti.</p></section><div class="stats-grid"><div class="stat"><strong>26</strong><span>A Nest</span></div><div class="stat"><strong>14</strong><span>Sfera d'influenza</span></div><div class="stat"><strong>10</strong><span>Dislocati</span></div><div class="stat"><strong>50</strong><span>Totale</span></div></div><div class="district-grid">${districts.map((d,i)=>`<a class="district-chip ${i===0?'current':''}" href="${i===0?'#rovere':'#distretti'}"><span class="district-art"><img src="${window.siteImages.distretti[i]}" alt="" loading="lazy"></span><span>${d}</span></a>`).join("")}</div>`},
  rovere:{label:"Distretto Rovere",render:()=>`
  <section class="page-intro"><div class="eyebrow">Nest</div><h1 class="page-title">Distretto Rovere</h1><p class="page-lede">Il distretto Rovere della città di Nest, è un distretto situato nella zona centrale della città, tra viuzze popolari nella piazza del distretto in passato veniva stoccato e accumulato legname, e divenne tradizione commerciarne diversi tipi, tra cui, principalmente, legno di Rovere.</p></section><p class="source-note">Come in tutti i distretti della Confraternita, ci sono sia membri di Rango 1 che di Rango 2.<br>Tradizionalmente, l'unico membro considerato di Rango 3 è il coordinatore del distretto.</p><nav class="page-actions rovere-actions" aria-label="Sezioni del Distretto Rovere"><a class="button" href="#cassa">Cassa distretto</a><a class="button secondary" href="#bacheca">Bacheca</a><a class="button secondary" href="#taverna">Giochi da Taverna</a></nav>${Object.keys(roster).map(rank=>`<section class="rank-block"><h2 class="rank-title">${rank==='3'?'Coordinatore':rank==='0'?'Rango 0, Affiliati':`Rango ${rank}`}</h2><div class="roster-grid" data-roster-rank="${rank}"></div></section>`).join("")}`},
 personaggi:{label:"Altri NPC",render:()=>`<section class="page-intro"><h1 class="page-title">Altri NPC</h1></section><div data-character-missions></div>`},
 taverna:{label:"Giochi da taverna",render:()=>`<section class="page-intro"><div class="eyebrow">Distretto Rovere</div><h1 class="page-title">Giochi da taverna</h1></section><div class="game-tabs" role="tablist" aria-label="Giochi da taverna">${games.map((g,i)=>`<button class="game-tab" role="tab" id="tab-${i}" aria-controls="gamePanel" aria-selected="${i===0}" data-game="${i}">${g.name}</button>`).join("")}</div><section class="game-panel" id="gamePanel" role="tabpanel" aria-labelledby="tab-0"></section>`},
 calendario:{label:"Calendario",render:()=>window.LetherelSitePages.renderCalendarPage(calendarData, adventureData)},
 regno:{label:"Storia di Letherel",render:()=>`<article class="world-copy world-map-page">${window.regnoContent||""}</article>`},
 luoghi:{label:"Luoghi del mondo",render:()=>window.LetherelSitePages.renderPlacesPage(places)},
 avventure:{label:"Avventure",render:()=>window.LetherelSitePages.renderAdventurePage(adventureData, adventureParticipantHref, adventurePlayerHref)},
 ost:{label:"OST",render:adventure=>window.LetherelSitePages.renderSoundtrackPage(adventure)},
  players:{label:"Players",render:renderPlayerDirectory},
  casate:{label:"Casate",render:()=>`<section class="page-intro houses-intro"><div class="eyebrow">Regno di Letherel</div><h1 class="page-title">Casate</h1><p class="page-lede">Nel Regno di Letherel, il potere si articola attraverso un sistema di aree di influenza anziché territori rigidamente definiti. Sulle mappe sono segnate le aree di influenza approssimative delle casate maggiori. Le casate esercitano la loro autorità attraverso una rete di relazioni economiche, militari e politiche: le casate nobili mantengono il proprio status attraverso ricchezza e prestigio storico; quelle importanti derivano il potere dal controllo di risorse chiave e dalla forza militare; le casate minori mantengono autonomia locale pur necessitando della protezione di casate più potenti. Le altre famiglie offrono servizi e tributi alle casate maggiori in cambio di protezione e giurano loro fedeltà.</p><p class="page-lede">L'amministrazione è stratificata: le città conservano consigli locali mentre le casate dominanti nominano rappresentanti per la supervisione e la raccolta dei tributi. I Whiteflower fungono da banca centrale informale e a volte aiutano a mediare dispute tra territori. Questo sistema dinamico permette cambiamenti nei rapporti di potere: casate un tempo potenti possono decadere, mentre altre possono ascendere attraverso commercio, alleanze o controllo di risorse strategiche come il Syrum. Il potere deriva più dalla capacità di esercitare influenza che dal controllo diretto del territorio.</p><p class="page-lede">Ogni casata discende, e in qualche misura ancora è, da una grande famiglia o da gruppi di famiglie: esiste quindi un nucleo familiare con un lignaggio principale, che può essere umano, tiefling, elfico e così via. Membri di casate vassalle possono entrare formalmente in una casata assumendone il cognome attraverso matrimoni o, in casi peculiari, per un vassallaggio storico tramandato da generazioni.</p></section><div class="house-grid">${houses.map((house,i)=>`<article class="house ${house.rank==='Nobile'?'house-noble':house.rank==='Importante'?'house-important':house.rank==='Casata minore'?'house-minor':''} ${['Jart','Rilva','Vendril'].includes(house.name)?'house-declined':''}" id="${houseAnchor(house.name)}"><img src="${window.siteImages.casate[i]}" alt=""><div class="house-copy"><strong>${house.name}</strong><small>${house.rank} · ${house.race}</small><p>${house.text}</p></div></article>`).join("")}</div>`}
};
function cassaText(value){return escapeHtml(String(value||"")).replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>");}
function cassaParagraphs(value){return String(value||"").split(/\r?\n+/).map(line=>line.trim()).filter(Boolean).map(line=>`<p>${cassaText(line)}</p>`).join("");}
function cassaCost(value){const raw=String(value??"").trim();if(!raw)return"";const amount=Number(raw.replace(",","."));return Number.isFinite(amount)?`${amount.toLocaleString("it-IT",{maximumFractionDigits:2})} mo`:`${raw} mo`;}
let cassaFrameTemplate="";
const CASSA_BASE_SATURATION=.66;
function cassaAccentColor(color){const source=color.toLocaleLowerCase("it")==="#a92e35"?"#b77479":color,red=parseInt(source.slice(1,3),16)/255,green=parseInt(source.slice(3,5),16)/255,blue=parseInt(source.slice(5,7),16)/255,max=Math.max(red,green,blue),min=Math.min(red,green,blue),delta=max-min,lightness=(max+min)/2;if(!delta)return source;let hue=0;if(max===red)hue=60*(((green-blue)/delta)%6);else if(max===green)hue=60*((blue-red)/delta+2);else hue=60*((red-green)/delta+4);if(hue<0)hue+=360;const chroma=(1-Math.abs(2*lightness-1))*CASSA_BASE_SATURATION,x=chroma*(1-Math.abs((hue/60)%2-1)),match=lightness-chroma/2,values=hue<60?[chroma,x,0]:hue<120?[x,chroma,0]:hue<180?[0,chroma,x]:hue<240?[0,x,chroma]:hue<300?[x,0,chroma]:[chroma,0,x];return `#${values.map(value=>Math.round((value+match)*255).toString(16).padStart(2,"0")).join("")}`;}
function cassaFrameStyle(color,originalColor=color){if(!cassaFrameTemplate)return"url(\"./media/sito/interfaccia/card-frame.svg\")";const opacity=originalColor.toLocaleLowerCase("it")==="#a92e35"?"0.53":"1",svg=cassaFrameTemplate.replace(/#d9bf78/gi,color).replace(/#CASSA_ACCENT/g,color).replace(/<g stroke=/,`<g opacity="${opacity}" stroke=`);return `url('data:image/svg+xml,${encodeURIComponent(svg)}')`;}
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
  const cost = cassaCost(data.cost);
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
function renderCassaPage(){const cards=cassaItems.map(item=>renderCassaItem(item)).join("");return `<section class="page-intro"><div class="eyebrow">Distretto Rovere</div><h1 class="page-title">Cassa Distretto</h1><p class="page-lede">La Cassa è il magazzino del distretto per gli oggetti che PG e giocatori scelgono di condividere. Un oggetto magico trovato da un PG può restare a disposizione dei personaggi futuri del suo giocatore; il giocatore può anche prestarlo a chiunque glielo chieda, se dà il permesso. Anche gli NPC possono lasciare oggetti in Cassa: questi si prendono in prestito solo con il permesso del proprietario.</p></section><div class="section-heading"><div><h2>Oggetti in cassa</h2></div></div><div class="cassa-card-grid">${cards||'<p class="empty-state">Nessun oggetto in cassa.</p>'}</div>`;}
pages.cassa={label:"Cassa Distretto",render:renderCassaPage};
const content=document.getElementById("content"),crumb=document.getElementById("crumbCurrent");
function slugify(value){return value.toLocaleLowerCase("it").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");}
function characterAnchor(name){return `personaggio-${slugify(name)}`;}
function houseAnchor(name){return `casata-${slugify(name)}`;}
function splitLongLoreParagraphs(root){root.querySelectorAll("p").forEach(paragraph=>{if(paragraph.children.length||paragraph.textContent.length<700)return;const sentences=paragraph.textContent.match(/[^.!?]+[.!?]+(?:[”’"])?|[^.!?]+$/g)||[paragraph.textContent];if(sentences.length<4)return;const chunks=[];let chunk="";for(const sentence of sentences){chunk+=sentence;if(chunk.length>=420){chunks.push(chunk.trim());chunk="";}}if(chunk.trim())chunks.push(chunk.trim());if(chunks.length<2)return;const fragment=document.createDocumentFragment();for(const text of chunks){const p=document.createElement("p");p.textContent=text;fragment.append(p);}paragraph.replaceWith(fragment);});}
function linkLoreReferences(root){const characterNames=Object.values(roster).flat().filter(name => { const card = window.roverePlayerCards?.[playerNameKey(name)]; return card && isVisible(card); }),houseNames=houses.map(house=>house.name),targets=[...characterNames.map(name=>({name,href:`#rovere/${characterAnchor(name)}`})),...houseNames.map(name=>({name,href:`#casate/${houseAnchor(name)}`}))].sort((a,b)=>b.name.length-a.name.length);root.querySelectorAll("a[href^='#']").forEach(link=>{const raw=link.textContent.trim(),label=raw.includes("|")?raw.slice(raw.lastIndexOf("|")+1).trim():raw;link.textContent=label;const character=characterNames.find(name=>name.toLocaleLowerCase("it")===label.toLocaleLowerCase("it")),house=houseNames.find(name=>name.toLocaleLowerCase("it")===label.toLocaleLowerCase("it"));if(character)link.href=`#rovere/${characterAnchor(character)}`;else if(house)link.href=`#casate/${houseAnchor(house)}`;});if(!targets.length)return;const pattern=new RegExp(targets.map(item=>item.name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|"),"giu"),walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(node){if(!node.nodeValue.trim()||node.parentElement.closest("a,script,style,h1,h2,h3,h4,nav,button,.house-copy > strong"))return NodeFilter.FILTER_REJECT;return NodeFilter.FILTER_ACCEPT;}}),nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);for(const node of nodes){const text=node.nodeValue,fragment=document.createDocumentFragment();let cursor=0,match;pattern.lastIndex=0;while((match=pattern.exec(text))){if(match.index>cursor)fragment.append(document.createTextNode(text.slice(cursor,match.index)));const target=targets.find(item=>item.name.toLocaleLowerCase("it")===match[0].toLocaleLowerCase("it"));if(target){const a=document.createElement("a");a.href=target.href;a.textContent=match[0];fragment.append(a);}else fragment.append(document.createTextNode(match[0]));cursor=match.index+match[0].length;}if(cursor){if(cursor<text.length)fragment.append(document.createTextNode(text.slice(cursor)));node.replaceWith(fragment);}}}
function renderGame(index=0){const game=games[index],detail=window.tavernaContent[index],images=detail?.images||[],galleryMarkup=images.map(image=>`<img src="${escapeHtml(image.src)}" alt="${escapeHtml(image.alt||game.name)}" loading="lazy">`).join(""),gallery=galleryMarkup?`<div class="game-gallery${images.length===1?' single-image':''}">${galleryMarkup}</div>`:"",panel=document.getElementById("gamePanel");if(!panel)return;panel.setAttribute("aria-labelledby",`tab-${index}`);panel.innerHTML=`<div class="eyebrow">${game.name}</div><h2>${game.name}</h2>${gallery}${(detail?.sections||[]).map(section=>`<section class="game-section">${section.title?`<h3>${escapeHtml(section.title)}</h3>`:''}${(section.text||[]).map(line=>`<p>${escapeHtml(line)}</p>`).join("")}${section.images?.length?`<div class="game-gallery${section.images.length===1?" single-image":""}">${section.images.map(image=>`<img src="${escapeHtml(image.src)}" alt="${escapeHtml(image.alt||game.name)}" loading="lazy">`).join("")}</div>`:""}${section.list?.length?`<ul>${section.list.map(line=>`<li>${escapeHtml(line)}</li>`).join("")}</ul>`:''}${(section.after||[]).map(line=>`<p>${escapeHtml(line)}</p>`).join("")}</section>`).join("")}`;document.querySelectorAll(".game-tab").forEach((tab,i)=>tab.setAttribute("aria-selected",String(i===index)));}
function playerNameKey(value){return String(value||"").toLocaleLowerCase("it").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[’']/g,"'").replace(/'\s+/g,"'").replace(/\s+/g," ").trim();}
function renderRovereRoster(root) {
  for (const container of root.querySelectorAll("[data-roster-rank]")) {
    const rank = container.dataset.rosterRank;
    let simpleGrid = null;
    for (const name of roster[rank] || []) {
      const player = window.roverePlayerCards?.[playerNameKey(name)];
      if (!player) {
        console.warn("[player-cards] JSON mancante per " + name + ".");
        continue;
      }
      if (!isVisible(player)) continue;
      const options = { anchor: characterAnchor(name) };
      if (player.simpleCard === true) {
        if (!simpleGrid) {
          simpleGrid = document.createElement("div");
          simpleGrid.className = "simple-card-grid";
          container.append(simpleGrid);
        }
        window.insertPlayerCard(simpleGrid, player, options);
      } else {
        simpleGrid = null;
        const insertCard = rank === "3" ? window.insertCoordinatorCard : window.insertPlayerCard;
        insertCard(container, player, options);
      }
    }
    if (!container.childElementCount) container.closest(".rank-block").hidden = true;
  }
}
const playerCardsByFile = new Map();

function renderPlayerDirectory() {
  const entries = [...playerCardsByFile].map(([file, data]) => ({ file, data }));
  return playerDirectory.render(playerDirectory.collect(playerProfiles, entries, adventureData), rovereCharacterHref, playerProfileAnchors);
}

function adventurePlayerHref(name) {
  const anchor = playerProfileAnchors.get(playerDirectory.nameKey(name));
  return anchor ? `#players/${encodeURIComponent(anchor)}` : "";
}

function rovereCharacterHref(player) {
  if (!isVisible(player)) return "";
  const key = playerNameKey(player.nome);
  const rosterName = Object.values(roster).flat().find(name => playerNameKey(name) === key);
  return rosterName ? `#rovere/${encodeURIComponent(characterAnchor(rosterName))}` : "";
}

async function loadPlayerCardData() {
  try {
    const { entries } = await contentCatalog.characters();
    for (const { file, data: player, error } of entries) {
      if (error) console.warn(`[player-cards] Impossibile caricare ${file}.`, error);
      else if (player?.nome) playerCardsByFile.set(file, player);
    }
  } catch (error) {
    console.warn("[player-cards] Schede JSON non caricate.", error);
  }
  window.roverePlayerCards = Object.fromEntries([...playerCardsByFile.values()].map(player => [playerNameKey(player.nome), player]));
}

function adventureParticipantHref(file, adventureId) {
  const player = playerCardsByFile.get(file);
  if (!player || !isVisible(player)) return "";
  const assigned = characterMissionIds(player);
  const visible = collectCharacterMissions(adventureData).filter(mission =>
    mission.showInMissionCharacters && assigned.includes(mission.id)
  );
  const missionUrl = id => `#personaggi/${encodeURIComponent(missionCharacterAnchor(id, player.nome))}`;
  if (visible.some(mission => mission.id === adventureId)) return missionUrl(adventureId);
  const rovereLink = rovereCharacterHref(player);
  if (rovereLink) return rovereLink;
  if (visible.length) return missionUrl(visible[0].id);
  const place = places.find(entry => !Object.hasOwn(pages, entry.id) && Array.isArray(entry.characters) && entry.characters.includes(file));
  return place ? `#${encodeURIComponent(place.id)}/${encodeURIComponent(characterAnchor(player.nome))}` : "";
}

function missionCharacterAnchor(id, name) {
  return `${window.LetherelCharacterMissions.anchorFor(id)}-${characterAnchor(name)}`;
}
let playerCardDataPromise;
let rovereRenderRevision=0;
function ensurePlayerCardData(){if(window.roverePlayerCards)return Promise.resolve();if(!playerCardDataPromise)playerCardDataPromise=loadPlayerCardData();return playerCardDataPromise;}

function renderMissionCharacters(root) {
  const cards = Object.values(window.roverePlayerCards || {}).filter(isVisible);
  const missions = collectCharacterMissions(adventureData).filter(mission => mission.showInMissionCharacters);
  const archive = root.querySelector("[data-character-missions]");
  if (!missions.length) {
    archive.textContent = "Nessuna avventura da mostrare.";
    return;
  }
  const anchor = window.LetherelCharacterMissions.anchorFor;
  const links = missions.map(({ id, title }) =>
    `<a class="button secondary" href="#personaggi/${encodeURIComponent(anchor(id))}">${escapeHtml(title)}</a>`
  ).join("");
  const sections = missions.map(({ id, title }) => `
    <section class="rank-block">
      <h2 class="rank-title mission-character-title" id="${escapeHtml(anchor(id))}">${escapeHtml(title)}</h2>
      <div class="simple-card-grid" data-character-mission="${escapeHtml(id)}"></div>
    </section>
  `).join("");
  archive.innerHTML = `<nav class="page-actions rovere-actions mission-character-actions" aria-label="Missioni">${links}</nav>${sections}`;
  for (const grid of archive.querySelectorAll("[data-character-mission]")) {
    const id = grid.dataset.characterMission;
    const { npcOrder } = missions.find(mission => mission.id === id);
    const assigned = cards.filter(card => characterMissionIds(card).includes(id));
    for (const card of window.LetherelCharacterMissions.sortCharacters(assigned, npcOrder)) {
      window.insertPlayerCard(grid, { ...card, simpleCard: true }, { anchor: missionCharacterAnchor(id, card.nome) });
    }
    if (!grid.childElementCount) {
      grid.insertAdjacentHTML("beforebegin", '<p class="mission-character-empty">Nessun personaggio assegnato.</p>');
      grid.remove();
    }
  }
}
async function loadRosterData() {
  try { roster = await contentCatalog.read("roster"); }
  catch (error) { console.warn("[roster] JSON non caricato.", error); }
}
async function loadCalendarData(){calendarData=await loadJson("./assets/data/calendario.json",{context:"calendario",resource:"Calendario",validate:data=>!!data&&typeof data==="object"&&Array.isArray(data.timeline),invalidMessage:"Il JSON del calendario non contiene gli elementi della timeline.",fallback:{currentLabel:"Tempo attuale",timeline:[]}});}

async function loadPlayerProfiles() {
  const data = await loadJson("./assets/data/players.json", {
    context: "players", resource: "Players", validate: value => Array.isArray(value?.players),
    invalidMessage: "Il JSON dei Players non contiene i profili.", fallback: { players: [] }
  });
  playerProfiles = data.players;
  playerProfileAnchors = playerDirectory.profileAnchors(playerProfiles);
}
async function loadCassaData(){const data=await loadJson("./assets/data/cassa.json",{context:"cassa",resource:"Cassa",validate:data=>!!data&&Array.isArray(data.items),invalidMessage:"Il JSON della Cassa non contiene l’elenco degli oggetti.",fallback:null});cassaItems=(data?.items||[]).filter(item=>item&&typeof item.data==="object"&&!Array.isArray(item.data));try{const frameResponse=await fetch("./media/sito/interfaccia/cassa-card-frame.svg");if(frameResponse.ok)cassaFrameTemplate=await frameResponse.text();}catch{cassaFrameTemplate="";}}
let places = [];
const placesById = new Map();
let atlasPromise;

function loadInteractiveMap() {
  atlasPromise ||= fetchJson("./" + interactiveMap.dataPath).then(interactiveMap.normalize).catch(error => {
    console.warn("[mappa interattiva] Marcatori non caricati.", error);
    atlasPromise = null;
    return interactiveMap.blank();
  });
  return atlasPromise;
}

async function loadPlaceItemPresets() {
  try {
    const presets = await contentCatalog.presets();
    return new Map(presets.filter(preset => isItemPreset(preset) && preset.data.name)
      .map(preset => [preset.id, preset]));
  } catch (error) {
    console.warn("[oggetti dei luoghi] Preset non caricati.", error);
    return new Map();
  }
}

async function loadPlacesData() {
  const data = await loadJson("./assets/data/luoghi.json", {
    context: "luoghi", validate: data => Array.isArray(data?.places),
    invalidMessage: "Il JSON dei luoghi non contiene l'elenco places.", fallback: { places: [] }
  });
  const entries = data.places.filter(place => place?.id && place.name && place.zone);
  const hasLinkedItems = entries.some(place =>
    Array.isArray(place.items) && place.items.some(item => item?.presetId)
  );
  const presets = hasLinkedItems ? await loadPlaceItemPresets() : new Map();
  places = entries.map(place => {
    if (!Array.isArray(place.items)) return place;
    const items = place.items.map(item => {
      const preset = presets.get(item?.presetId);
      return preset ? { ...item, data: itemPresetData(preset) } : item;
    });
    return { ...place, items };
  });
  for (const place of places) placesById.set(place.id, place);
}

function renderPlaceCharacters(root, place) {
  const grid = root.querySelector("[data-place-characters]");
  if (!grid) return;
  for (const file of place.characters) {
    const card = playerCardsByFile.get(file);
    if (card && isVisible(card)) window.insertPlayerCard(grid, { ...card, simpleCard: true }, { anchor: characterAnchor(card.nome) });
  }
  grid.parentElement.hidden = !grid.childElementCount;
}

async function loadAdventuresData() {
  try { adventureData = await contentCatalog.read("adventures"); }
  catch (error) { console.warn("[adventures] JSON non caricato.", error); }
}
function formatAudioTime(seconds){if(!Number.isFinite(seconds)||seconds<0)return "0:00";const minutes=Math.floor(seconds/60),remainder=String(Math.floor(seconds%60)).padStart(2,"0");return `${minutes}:${remainder}`;}
function bindAudioPlayers(root) {
  const players = [...root.querySelectorAll(".mood-player")];
  const audioElements = players.map(player => player.querySelector(".mood-audio"));
  for (const [index, player] of players.entries()) {
    const audio = audioElements[index];
    const button = player.querySelector(".mood-play");
    const seek = player.querySelector(".mood-seek");
    const current = player.querySelector(".mood-current");
    const total = player.querySelector(".mood-total");
    const info = player.querySelector(".mood-info");
    const popup = player.querySelector(".mood-song-popup");
    let dismissTimer;

    function update() {
      const playing = !audio.paused;
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      const progress = duration ? audio.currentTime / duration : 0;
      button.firstElementChild.textContent = playing ? "Ⅱ" : "▶";
      button.setAttribute("aria-label", `${playing ? "Metti in pausa" : "Riproduci"} ${player.dataset.audioLabel}`);
      button.setAttribute("aria-pressed", String(playing));
      player.classList.toggle("is-playing", playing);
      seek.value = String(Math.round(progress * 1000));
      seek.disabled = !duration;
      seek.style.setProperty("--audio-progress", `${progress * 100}%`);
      current.textContent = formatAudioTime(audio.currentTime);
      total.textContent = formatAudioTime(duration);
    }

    function setPopup(open) {
      if (!popup) return;
      clearTimeout(dismissTimer);
      popup.hidden = !open;
      info.setAttribute("aria-expanded", String(open));
    }

    if (popup) {
      function scheduleHide() {
        clearTimeout(dismissTimer);
        dismissTimer = setTimeout(() => setPopup(false), 1000);
      }
      info.addEventListener("click", () => setPopup(popup.hidden));
      info.addEventListener("mouseleave", scheduleHide);
      popup.addEventListener("mouseenter", () => clearTimeout(dismissTimer));
      popup.addEventListener("mouseleave", scheduleHide);
    }
    audio.addEventListener("play", () => {
      for (const other of audioElements) if (other !== audio) other.pause();
      update();
    });
    for (const type of ["pause", "timeupdate", "loadedmetadata", "durationchange", "ended"]) {
      audio.addEventListener(type, update);
    }
    button.addEventListener("click", async () => {
      setPopup(false);
      if (!audio.paused) {
        audio.pause();
        return;
      }
      try { await audio.play(); }
      catch { update(); }
    });
    seek.addEventListener("input", () => {
      if (audio.duration) audio.currentTime = Number(seek.value) / 1000 * audio.duration;
    });
    update();
  }
}

function closeAudioPopups() {
  for (const popup of content.querySelectorAll(".mood-song-popup:not([hidden])")) {
    popup.hidden = true;
    popup.closest(".mood-player")?.querySelector(".mood-info")?.setAttribute("aria-expanded", "false");
  }
}
function removeObsidianFooter(root){root.querySelectorAll("h1,h2,h3,h4").forEach(heading=>{if(!/^collegamenti$/i.test(heading.textContent.trim()))return;let item=heading.nextElementSibling;while(item&&!/^H[1-4]$/.test(item.tagName)){const next=item.nextElementSibling;item.remove();item=next;}heading.remove();});root.querySelectorAll("p").forEach(paragraph=>{if(!/^tags?\s*:/i.test(paragraph.textContent.trim()))return;const divider=paragraph.previousElementSibling;if(divider?.matches("p")&&/^[-—_]{3,}$/.test(divider.textContent.trim()))divider.remove();paragraph.remove();});}
function closeMenu(){document.getElementById("sidebar").classList.remove("open");document.getElementById("sidebarScrim").classList.remove("show");document.getElementById("menuButton").setAttribute("aria-expanded","false");}
function parseRoute(raw = location.hash.slice(1)) {
  const separator = raw.indexOf("/");
  try {
    const page = decodeURIComponent(separator < 0 ? raw : raw.slice(0, separator)) || "confraternita";
    const anchor = separator < 0 ? "" : decodeURIComponent(raw.slice(separator + 1));
    return { page, anchor };
  } catch {
    return { page: "confraternita", anchor: "" };
  }
}

function scrollToAnchor(anchor, revision) {
  if (!anchor) return;
  requestAnimationFrame(() => {
    if (revision === rovereRenderRevision) {
      document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
}

function decorateConfraternity() {
  const lore = content.querySelector(".lore-copy");
  if (!lore) return;
  const headings = [...lore.querySelectorAll("h2")];
  const origins = headings.find(heading => /^origini$/i.test(heading.textContent.trim()));
  const current = headings.find(heading => /^organizzazione attuale$/i.test(heading.textContent.trim()));
  const location = current?.nextElementSibling?.nextElementSibling;
  if (!origins || location?.tagName !== "P") return;

  const image = window.siteImages.inline?.regnoFondazione;
  const art = document.createElement("img");
  art.className = "confraternity-foundation-art";
  art.src = image?.src || "./media/sito/regno/regno-fondazione-confraternita.png";
  art.alt = image?.alt || "La fondazione della Confraternita tra le rovine.";
  art.loading = "lazy";
  origins.after(art);

  const crest = document.createElement("img");
  crest.className = "confraternity-current-crest";
  crest.src = "./media/sito/regno/stemmi/Confraternita.png";
  crest.alt = "Stemma della Confraternita";
  location.before(crest);
}

function decorateWorld() {
  const world = content.querySelector(".world-copy");
  if (!world) return;
  const rawIndex = world.querySelector(":scope > p");
  world.querySelectorAll("[data-inline-image]").forEach(marker => {
    const image = window.siteImages.inline?.[marker.dataset.inlineImage];
    if (!image) return;
    const figure = document.createElement("img");
    figure.className = `lore-inline-image lore-inline-image-${image.align || "right"}`;
    if (image.size) figure.classList.add(`lore-inline-image-${image.size}`);
    figure.src = image.src;
    figure.alt = image.alt || "";
    figure.loading = "lazy";
    marker.replaceWith(figure);
  });
  world.querySelectorAll("[data-image-placeholder]").forEach(marker => {
    const figure = document.createElement("div");
    figure.className = "image-placeholder world-image-placeholder";
    if (marker.dataset.align) figure.classList.add("lore-inline-image", `lore-inline-image-${marker.dataset.align}`);
    figure.setAttribute("role", "img");
    figure.setAttribute("aria-label", marker.dataset.imagePlaceholder || "Immagine del Regno di Letherel");
    marker.replaceWith(figure);
  });
  if (!rawIndex?.textContent.trim().startsWith("###### Indice")) return;
  const nav = document.createElement("nav");
  nav.className = "world-index";
  nav.setAttribute("aria-label", "Indice del Regno");
  nav.innerHTML = "<h2>Indice</h2><ol></ol>";
  const list = nav.querySelector("ol");
  for (const link of rawIndex.querySelectorAll("a")) {
    const target = (link.getAttribute("href") || "").replace(/^#/, "").split("|").pop().trim();
    const item = document.createElement("li");
    const indexLink = document.createElement("a");
    indexLink.href = `#regno/${encodeURIComponent(target)}`;
    indexLink.textContent = link.textContent.replace(/^\s*\d+\.\s*/, "").split("|").pop().trim();
    item.append(indexLink);
    list.append(item);
  }
  rawIndex.replaceWith(nav);
}

function decorateLore(hash) {
  if (hash === "confraternita") decorateConfraternity();
  if (hash === "regno") decorateWorld();
  content.querySelectorAll(".world-copy, .lore-copy, .member-description, .member-achievements, .house-copy")
    .forEach(root => {
      splitLongLoreParagraphs(root);
      linkLoreReferences(root);
    });
}

let previousRoute = "";

async function render() {
  if (!rosterReady) return;
  const revision = ++rovereRenderRevision;
  const isCurrent = () => revision === rovereRenderRevision;
  previousRoute = location.hash.slice(1);
  const { page: hash, anchor } = parseRoute();
  if (hash === "players") {
    await ensurePlayerCardData();
    if (!isCurrent()) return;
  }
  const soundtrackAdventure = hash === "ost" ? adventureData.adventures.find(adventure =>
    adventure?.id === anchor && isVisible(adventure) && Array.isArray(adventure.soundtrack)) : undefined;
  const place = Object.hasOwn(pages, hash) ? null : placesById.get(hash);
  const page = place
    ? { label: place.name, render: () => window.LetherelSitePages.renderPlacePage(place,
        item => renderCassaItem(item, { showOwner: false, useSiteFrame: true }), adventureData.adventures) }
    : pages[hash] || pages.confraternita;

  content.querySelectorAll(".mood-audio").forEach(audio => audio.pause());
  const hasAdventureReferences = hash === "avventure" && adventureData.adventures.some(adventure =>
    Array.isArray(adventure.participants) && adventure.participants.some(person => person?.characterRef));
  const label = hash === "ost" ? window.LetherelSitePages.soundtrackTitle(soundtrackAdventure) : page.label;
  const activeSection = hash === "ost" ? "avventure" : hash;
  content.innerHTML = page.render(soundtrackAdventure);
  removeObsidianFooter(content);
  crumb.textContent = label;
  document.title = `${label} · Letherel`;
  document.querySelectorAll("[data-route]").forEach(link => link.classList.toggle("active", link.dataset.route === activeSection));
  closeMenu();
  content.focus({ preventScroll: true });
  if ((place && !anchor) || hash === "ost") window.scrollTo({ top: 0, behavior: "instant" });

  if (hash === "bacheca") window.LetherelBacheca.render(content, isCurrent);
  if (hash === "taverna") renderGame(0);
  if (hash === "luoghi") {
    const map = content.querySelector("[data-interactive-map]");
    const renderMap = interactiveMap.mount(map, "./" + interactiveMap.imagePath);
    loadInteractiveMap().then(atlas => {
      if (isCurrent()) interactiveMap.mountFilters(map, atlas, filtered => renderMap(filtered, places));
    });
  }

  const hasPlaceCharacters = Array.isArray(place?.characters) && place.characters.length > 0;
  const hasLore = Boolean(content.querySelector(".world-copy, .lore-copy, .member-description, .member-achievements, .house-copy"));
  if (hash === "rovere" || hash === "personaggi" || hasPlaceCharacters || hasAdventureReferences || hasLore) {
    await ensurePlayerCardData();
    if (!isCurrent()) return;
  }
  if (hash === "rovere") renderRovereRoster(content);
  if (hash === "personaggi") renderMissionCharacters(content);
  if (hasPlaceCharacters) renderPlaceCharacters(content, place);
  if (hasAdventureReferences) content.innerHTML = page.render();

  decorateLore(hash);
  bindAudioPlayers(content);
  if (hash !== "ost") scrollToAnchor(anchor, revision);
}

function initRovereMenu(){
  const group=document.getElementById("rovereNavGroup"),toggle=group.querySelector(".nav-group-toggle");
  let openTimer,closeTimer;
  const open=()=>{clearTimeout(openTimer);clearTimeout(closeTimer);group.classList.add("is-open");toggle.setAttribute("aria-expanded","true");};
  const close=()=>{clearTimeout(openTimer);clearTimeout(closeTimer);group.classList.remove("is-open");toggle.setAttribute("aria-expanded","false");};
  group.addEventListener("pointerenter",event=>{if(event.pointerType==="mouse"){clearTimeout(closeTimer);if(!group.classList.contains("is-open"))openTimer=setTimeout(open,350);}});
  group.addEventListener("pointerleave",event=>{if(event.pointerType==="mouse"){clearTimeout(openTimer);closeTimer=setTimeout(close,180);}});
  group.addEventListener("focusin",event=>{if(event.target!==toggle)open();});
  group.addEventListener("focusout",event=>{if(!group.contains(event.relatedTarget))close();});
  toggle.addEventListener("click",()=>group.classList.contains("is-open")?close():open());
  group.querySelectorAll(".nav-flyout a").forEach(link=>link.addEventListener("click",close));
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&group.classList.contains("is-open")){const returnFocus=toggle.offsetParent===null?group.querySelector(".nav-group-label>a"):toggle;returnFocus.focus();close();}});
}
window.addEventListener("hashchange",render);
document.addEventListener("click", event => {
  if (!event.target.closest?.(".mood-info, .mood-song-popup")) closeAudioPopups();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeAudioPopups();
});
window.addEventListener("DOMContentLoaded", async () => {
  await Promise.all([loadRosterData(), loadCalendarData(), loadPlayerProfiles(), loadCassaData(), loadAdventuresData(), loadPlacesData()]);
  rosterReady = true;
  initRovereMenu();
  render();
  const menuButton = document.getElementById("menuButton");
  menuButton.addEventListener("click", () => {
    const open = document.getElementById("sidebar").classList.toggle("open");
    document.getElementById("sidebarScrim").classList.toggle("show", open);
    menuButton.setAttribute("aria-expanded", String(open));
  });
  document.getElementById("sidebarScrim").addEventListener("click", closeMenu);
  content.addEventListener("click", event => {
    const link = event.target.closest("a[href^='#']");
    if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      const raw = link.hash.slice(1);
      const route = parseRoute(raw);
      if (raw && !raw.includes("/") && link.closest(".world-copy, .world-index")
          && !Object.hasOwn(pages, route.page) && !placesById.has(route.page)) {
        event.preventDefault();
        const target = parseRoute(`regno/${raw}`).anchor;
        history.pushState(null, "", `#regno/${encodeURIComponent(target)}`);
        render();
        return;
      }
      if (Object.hasOwn(pages, route.page) || placesById.has(route.page)) {
        event.preventDefault();
        history.pushState(null, "", link.hash);
        const anchor = route.page === parseRoute(previousRoute).page && document.getElementById(route.anchor);
        if (anchor) {
          previousRoute = link.hash.slice(1);
          scrollToAnchor(route.anchor, rovereRenderRevision);
        } else render();
        return;
      }
    }
    const tab = event.target.closest(".game-tab");
    if (tab) renderGame(Number(tab.dataset.game));
  });
});
