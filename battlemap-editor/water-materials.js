// Water textures can be painted or placed as ground tiles. Ice and shore materials
// deliberately do not count as water.
export const DEFAULT_WATER = { enabled: true, immersion: 65, ripples: 45, clarity: 65, flow: 0 };

export function isWaterAsset(asset) {
  const name = (asset ?? "").split("#")[0].split("/").at(-1).toLowerCase();
  return /(?:^|[-_ ])(?:acqua|water|river|stream|puddle|ruscello|fiume|stagno|pozza|pozze)(?:[-_ .]|$)/.test(name)
    && !/(?:ghiacci|ice|frozen|riva|shore|fango|sabbia)/.test(name);
}

export function waterEffectApplies(object, family) {
  if (object.waterMode === "off") return false;
  if (object.waterMode === "on") return true;
  return family?.category === "Rocce e minerali";
}
