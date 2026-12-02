(() => {
  const { documents, characterPath } = window.LetherelContent;
  const { assignmentIds } = window.LetherelCharacterMissions;
  const manifestPath = documents.characters.path;
  const rosterPath = documents.roster.path;
  const placesPath = documents.places.path;
  async function readArchive() {
    const catalog = LocalRepository.catalog;
    const [manifest, roster] = await Promise.all([catalog.read("characters"), catalog.read("roster")]);
    const entries = await catalog.readCharacterEntries(manifest);
    const unreadable = entries.find(entry => entry.error);
    if (unreadable) throw unreadable.error;
    return { manifest, entries, roster };
  }

  async function withRollback(operation) {
    const undo = [];
    const step = async (action, rollback) => {
      undo.push(rollback);
      await action();
    };
    try {
      return await operation(step);
    } catch (error) {
      const restoreErrors = [];
      for (const rollback of undo.reverse()) {
        try { await rollback(); }
        catch (failure) { restoreErrors.push(failure); }
      }
      if (restoreErrors.length) {
        throw new Error(`${error.message} Ripristino incompleto: ${restoreErrors.map(failure => failure.message).join("; ")}`, { cause: error });
      }
      throw error;
    }
  }

  async function removeIfPresent(path) {
    if (await LocalRepository.exists(path)) await LocalRepository.removeFile(path);
  }

  function normalize(value) {
    return String(value ?? "").toLocaleLowerCase("it").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  }

  function slugify(value) {
    return normalize(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  function rosterAfterChange(roster, previousName, nextName, nextRank) {
    const oldRank = Object.keys(roster).find(rank =>
      Array.isArray(roster[rank]) && roster[rank].some(name => normalize(name) === normalize(previousName))
    );
    const oldIndex = Array.isArray(roster[oldRank])
      ? roster[oldRank].findIndex(name => normalize(name) === normalize(previousName))
      : -1;
    const nextRoster = Object.fromEntries(Object.entries(roster).map(([rank, names]) => [
      rank,
      Array.isArray(names) ? names.filter(name => normalize(name) !== normalize(previousName)) : []
    ]));
    if (nextRank === null) return nextRoster;
    if (!Array.isArray(nextRoster[nextRank])) nextRoster[nextRank] = [];
    if (oldRank === nextRank && oldIndex >= 0) nextRoster[nextRank].splice(Math.min(oldIndex, nextRoster[nextRank].length), 0, nextName);
    else nextRoster[nextRank].unshift(nextName);
    return nextRoster;
  }

  async function updateAdventureCharacterReferences(previous, next, oldFile, newFile) {
    if (!previous) return;
    const previousIds = assignmentIds(previous);
    const nextIds = assignmentIds(next);
    const affected = previousIds.filter(id => previous.nome !== next?.nome || !nextIds.includes(id));
    const fileChanged = oldFile !== newFile;
    const nameChanged = Boolean(next && previous.nome !== next.nome);
    if (!affected.length && !fileChanged && !nameChanged) return;

    await LocalRepository.updateAdventures(current => {
      let changed = false;
      const entries = current.map(adventure => {
        const updates = {};
        if (affected.includes(adventure.id) && Array.isArray(adventure.npcOrder) && adventure.npcOrder.includes(previous.nome)) {
          updates.npcOrder = nextIds.includes(adventure.id)
            ? adventure.npcOrder.map(name => name === previous.nome ? next.nome : name)
            : adventure.npcOrder.filter(name => name !== previous.nome);
        }
        if (Array.isArray(adventure.participants)) {
          const participants = adventure.participants.map(person => {
            if (person?.characterRef !== oldFile) return person;
            if (!newFile) {
              const { characterRef, ...participant } = person;
              return participant;
            }
            if (nameChanged && normalize(person.name) === normalize(previous.nome)) {
              return { ...person, name: next.nome, characterRef: newFile };
            }
            return fileChanged ? { ...person, characterRef: newFile } : person;
          });
          if (participants.some((person, index) => person !== adventure.participants[index])) updates.participants = participants;
        }
        if (!Object.keys(updates).length) return adventure;
        changed = true;
        return { ...adventure, ...updates };
      });
      return changed ? entries : null;
    }, { locked: true });
  }

  async function updateCharacterReferences(step, previous, next, oldFile, newFile) {
    if (previous && oldFile !== newFile && await LocalRepository.exists(placesPath)) {
      const current = await LocalRepository.readJson(placesPath);
      let changed = false;
      const places = current.places.map(place => {
        if (!Array.isArray(place.characters) || !place.characters.includes(oldFile)) return place;
        changed = true;
        const characters = newFile
          ? [...new Set(place.characters.map(file => file === oldFile ? newFile : file))]
          : place.characters.filter(file => file !== oldFile);
        return { ...place, characters };
      });
      if (changed) {
        await step(() => LocalRepository.writeJson(placesPath, { ...current, places }),
          () => LocalRepository.writeJson(placesPath, current));
      }
    }
    await updateAdventureCharacterReferences(previous, next, oldFile, newFile);
  }

  function saveCharacter(player, rank, oldFile, expected) {
    return LocalRepository.serialize(async () => {
      const { entries, manifest, roster } = await readArchive();
      const previous = entries.find(entry => entry.file === oldFile)?.data;
      if (oldFile && !previous) throw new Error("La scheda da modificare non è più nell'archivio.");
      if (oldFile && JSON.stringify(previous) !== JSON.stringify(expected)) {
        throw new Error("La scheda è cambiata. Riaprila prima di salvare.");
      }
      const slug = slugify(player.nome);
      if (!slug) throw new Error("Inserisci un nome valido.");
      if (entries.some(entry => entry.file !== oldFile && normalize(entry.data.nome) === normalize(player.nome))) {
        throw new Error("Esiste già un personaggio con questo nome.");
      }
      const file = oldFile || `${slug}.json`;
      const path = characterPath(file);
      const fileChanged = file !== oldFile;
      if (fileChanged && (manifest.includes(file) || await LocalRepository.exists(path))) {
        throw new Error(`Esiste già il file ${file}. Scegli un nome diverso.`);
      }
      const nextManifest = oldFile ? manifest.map(item => item === oldFile ? file : item) : [...manifest, file];
      const nextRoster = previous
        ? rosterAfterChange(roster, previous.nome, player.nome, rank)
        : rank === null ? roster : { ...roster, [rank]: [player.nome, ...(Array.isArray(roster[rank]) ? roster[rank] : [])] };
      await withRollback(async step => {
        await step(() => LocalRepository.writeJson(path, player, { create: fileChanged }),
          () => fileChanged ? removeIfPresent(path) : LocalRepository.writeJson(path, previous));
        if (fileChanged) {
          await step(() => LocalRepository.writeJson(manifestPath, nextManifest), () => LocalRepository.writeJson(manifestPath, manifest));
        }
        if (JSON.stringify(nextRoster) !== JSON.stringify(roster)) {
          await step(() => LocalRepository.writeJson(rosterPath, nextRoster), () => LocalRepository.writeJson(rosterPath, roster));
        }
        if (oldFile && fileChanged) {
          await step(() => LocalRepository.removeFile(characterPath(oldFile)),
            () => LocalRepository.writeJson(characterPath(oldFile), previous, { create: true }));
        }
        await updateCharacterReferences(step, previous, player, oldFile, file);
      });
    });
  }

  function removeCharacter(file) {
    return LocalRepository.serialize(async () => {
      const { entries, manifest, roster } = await readArchive();
      const previous = entries.find(entry => entry.file === file)?.data;
      if (!previous) throw new Error("La scheda non è più nell'archivio.");
      const path = characterPath(file);
      const nextRoster = rosterAfterChange(roster, previous.nome, "", null);
      await withRollback(async step => {
        await step(() => LocalRepository.removeFile(path),
          () => LocalRepository.writeJson(path, previous, { create: true }));
        await step(() => LocalRepository.writeJson(manifestPath, manifest.filter(item => item !== file)),
          () => LocalRepository.writeJson(manifestPath, manifest));
        if (JSON.stringify(nextRoster) !== JSON.stringify(roster)) {
          await step(() => LocalRepository.writeJson(rosterPath, nextRoster), () => LocalRepository.writeJson(rosterPath, roster));
        }
        await updateCharacterReferences(step, previous, null, file, null);
      });
    });
  }

  window.LetherelCharacterStore = { normalize, saveCharacter, removeCharacter };
})();
