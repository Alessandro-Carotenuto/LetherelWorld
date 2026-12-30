(() => {
  const { escapeHtml } = window.LetherelShared;
  const { documents, characterPath } = window.LetherelContent;
  const directory = window.LetherelPlayerDirectory;
  const profileEditor = LocalRepository.createEditor(documents.playerProfiles.path);
  let profiles, entries, groups, headshotEditor;
  let selected = null;
  let busy = false;
  let loadRevision = 0;
  const field = id => document.getElementById(`player-directory-${id}`);
  const currentPlayer = () => groups.find(player => directory.nameKey(player.name) === selected);

  function report(message = "", kind = "") {
    field("message").textContent = message;
    field("message").dataset.kind = kind;
  }

  function renderPortrait() {
    const name = field("name").value.trim();
    const image = field("image").value;
    field("portrait").innerHTML = directory.profilePortrait({ name, image }, "../");
  }

  function render() {
    const player = currentPlayer();
    field("select").replaceChildren(new Option("Nuovo player", ""), ...groups.map(group =>
      new Option(group.name, directory.nameKey(group.name))));
    field("select").value = selected || "";
    field("name").value = player?.name || "";
    field("name").readOnly = Boolean(player);
    field("image").value = player?.image || "";
    renderPortrait();

    field("characters").innerHTML = player?.characters.length ? player.characters.map(({ file, card, adventures }) => `
      <li class="player-pg" data-pg-file="${escapeHtml(file)}">
        <button type="button" class="player-pg-link" data-pg-action="open">
          ${directory.headshot(card, "../")}${directory.characterHeading(card, { admin: true })}
        </button>
        <label class="alive-toggle player-pg-visibility">
          <input type="checkbox" data-show-hidden-pg${card.showInPlayersWhenHidden === true ? " checked" : ""}>
          <span><strong>Mostra in Players anche se nascosto</strong></span>
        </label>
        ${directory.adventureList(adventures, { admin: true })}
        <div class="player-pg-actions">
          <button type="button" class="admin-button secondary" data-pg-action="crop">Ritaglia headshot</button>
          ${card.headshot ? '<button type="button" class="admin-button secondary" data-pg-action="reset">Ripristina headshot</button>' : ""}
          <button type="button" class="admin-button secondary" data-pg-action="detach">Scollega PG</button>
        </div>
      </li>`).join("") : '<li class="empty-state">Nessun PG assegnato.</li>';

    const choices = entries.filter(({ data }) => data?.characterType === "PG" && data.nome
      && directory.nameKey(data.playerName) !== selected);
    field("pg").replaceChildren(new Option("Scegli un PG", ""), ...choices.map(({ file, data }) =>
      new Option(data.playerName ? `${data.nome} · ${data.playerName}` : data.nome, file)));
    field("assign").disabled = !player || !choices.length;
    field("pg").disabled = field("assign").disabled;
  }

  async function load() {
    const revision = ++loadRevision;
    const { catalog } = LocalRepository;
    const [saved, characters, adventures] = await Promise.all([
      profileEditor.read({ allowMissing: true }), catalog.characters(), catalog.read("adventures")
    ]);
    if (revision !== loadRevision) return;
    profiles = saved ?? { players: [] };
    if (!documents.playerProfiles.validate(profiles)) throw new Error("Il JSON dei Players non contiene i profili.");
    entries = characters.entries;
    groups = directory.collect(profiles.players, entries, adventures, { includeHidden: true });
    if (selected !== "" && !currentPlayer()) selected = directory.nameKey(groups[0]?.name);
    render();
  }

  async function openCharacter(file) {
    const editor = LocalRepository.createEditor(characterPath(file));
    const card = await editor.read();
    if (card?.characterType !== "PG") throw new Error("La scheda selezionata non è un PG.");
    return { editor, card };
  }

  async function updateCharacter(file, change) {
    const { editor, card } = await openCharacter(file);
    await editor.save(change(card));
  }

  async function run(operation, success) {
    if (busy) return;
    busy = true;
    report();
    try {
      await operation();
      await load();
      report(success, "success");
    } catch (error) {
      report(error.message, "error");
    } finally {
      busy = false;
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    await run(async () => {
      const name = field("name").value.trim();
      const image = field("image").value;
      const key = directory.nameKey(name);
      if (!key) throw new Error("Inserisci il nome del player.");
      if (!selected && groups.some(player => directory.nameKey(player.name) === key)) {
        throw new Error("C’è già un player con questo nome. Selezionalo nell’elenco.");
      }
      if (image && !/^\.\/(?:assets\/|media\/(?:sito|luoghi)\/)/.test(image)) {
        throw new Error("Scegli un ritratto da assets, media/sito o media/luoghi per pubblicarlo con il profilo.");
      }
      const players = profiles.players.filter(profile => directory.nameKey(profile.name) !== key);
      const value = { ...profiles, players: [...players, { name, image }] };
      await profileEditor.save(value, { create: true });
      selected = key;
    }, "Profilo salvato.");
  }

  function init() {
    headshotEditor = createPlayerHeadshotEditor();
    field("form").addEventListener("submit", saveProfile);
    field("select").addEventListener("change", event => {
      selected = event.target.value;
      report();
      render();
      if (!selected) field("name").focus();
    });
    field("name").addEventListener("input", renderPortrait);
    field("image").addEventListener("input", renderPortrait);
    field("assign").addEventListener("click", () => {
      const player = currentPlayer();
      const file = field("pg").value;
      if (!file || !player) return;
      run(() => updateCharacter(file, card => ({ ...card, playerName: player.name })), "PG assegnato.");
    });
    field("characters").addEventListener("change", async event => {
      const checkbox = event.target;
      if (!checkbox.matches("[data-show-hidden-pg]")) return;
      const checked = checkbox.checked;
      checkbox.checked = !checked;
      if (busy) return;
      const file = checkbox.closest("[data-pg-file]").dataset.pgFile;
      checkbox.disabled = true;
      try {
        await run(() => updateCharacter(file, card => {
          if (checked) card.showInPlayersWhenHidden = true;
          else delete card.showInPlayersWhenHidden;
          return card;
        }), "Visibilità in Players salvata.");
      } finally {
        checkbox.disabled = false;
      }
    });
    field("characters").addEventListener("click", async event => {
      const button = event.target.closest("[data-pg-action]");
      if (!button || busy) return;
      const file = button.closest("[data-pg-file]").dataset.pgFile;
      if (button.dataset.pgAction === "open") {
        document.dispatchEvent(new CustomEvent("letherel-edit-character", { detail: file }));
        return;
      }
      if (button.dataset.pgAction === "crop") {
        try {
          const { editor, card } = await openCharacter(file);
          headshotEditor.open(card, async headshot => {
            await editor.save({ ...card, headshot });
            await load();
            report("Headshot salvato.", "success");
          });
        } catch (error) {
          report(error.message, "error");
        }
        return;
      }
      const property = button.dataset.pgAction === "reset" ? "headshot" : "playerName";
      run(() => updateCharacter(file, card => {
        delete card[property];
        return card;
      }), property === "headshot" ? "Headshot ripristinato." : "PG scollegato.");
    });
  }

  window.PlayerDirectoryAdmin = { init, load };
})();
