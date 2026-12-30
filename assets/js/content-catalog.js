(() => {
  const documents = {
    characters: { path: "assets/data/player-cards/index.json", validate: Array.isArray },
    roster: { path: "assets/data/player-cards/roster.json", validate: value => value && typeof value === "object" && !Array.isArray(value) },
    playerProfiles: { path: "assets/data/players.json", validate: value => Array.isArray(value?.players) },
    adventures: { path: "assets/data/avventure.json", validate: value => Array.isArray(value?.adventures) },
    places: { path: "assets/data/luoghi.json", validate: value => Array.isArray(value?.places) },
    presets: { path: "local-admin/schede-stampabili.json", validate: value => Array.isArray(value) || Array.isArray(value?.presets) }
  };
  const characterPath = file => `assets/data/player-cards/${file}`;
  const isVisible = record => record?.visible !== false;
  const showsMissionCharacters = adventure => isVisible(adventure) && adventure?.showInMissionCharacters !== false;
  const isItemPreset = preset => Boolean(preset?.id && ["equipaggiamento", "risorsa"].includes(preset.type)
    && preset.data && typeof preset.data === "object" && !Array.isArray(preset.data));
  const itemPresetData = preset => ({ ...preset.data, type: preset.type });
  const isConsumable = data => data.consumable === true || /pozione|consumabil/i.test(`${data.category || ""} ${data.name || ""}`);

  class ContentCatalog {
    constructor(readJson) {
      this.readJson = readJson;
      this.pendingCharacters = null;
      this.pendingPresets = null;
    }

    async read(name) {
      const { path, validate } = documents[name];
      const value = await this.readJson(path);
      if (!validate(value)) throw new Error(`Formato JSON non valido: ${path}.`);
      return value;
    }

    async readCharacterEntries(manifest) {
      return Promise.all(manifest.map(async file => {
        try {
          return { file, data: await this.readJson(characterPath(file)) };
        } catch (error) {
          return { file, error };
        }
      }));
    }

    characters() {
      if (!this.pendingCharacters) {
        this.pendingCharacters = this.read("characters").then(async manifest => ({
          manifest,
          entries: await this.readCharacterEntries(manifest)
        })).finally(() => { this.pendingCharacters = null; });
      }
      return this.pendingCharacters;
    }

    async presets() {
      if (!this.pendingPresets) {
        this.pendingPresets = this.read("presets")
          .then(value => Array.isArray(value) ? value : value.presets)
          .catch(error => {
            if (error.name === "NotFoundError") return [];
            throw error;
          }).finally(() => { this.pendingPresets = null; });
      }
      return [...await this.pendingPresets];
    }
  }

  window.LetherelContent = { ContentCatalog, documents, characterPath, isVisible, showsMissionCharacters, isItemPreset, itemPresetData, isConsumable };
})();
