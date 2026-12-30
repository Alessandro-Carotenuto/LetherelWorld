import { validObject } from "./project.js";
import { objectBounds, shiftObjects } from "./map-tools.js";

const STORAGE_KEY = "letherel-battlemap-stamps-v1";

export function readStamps() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(data)) return [];
    return data.filter(stamp => typeof stamp?.name === "string" && stamp.name.trim()
      && typeof stamp.id === "string" && Array.isArray(stamp.objects)
      && stamp.objects.length && stamp.objects.every(validObject));
  } catch {
    return [];
  }
}

export function writeStamps(stamps) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stamps));
}

export function createStamp(name, objects) {
  const { x, y } = objectBounds(objects);
  return { id: crypto.randomUUID(), name, objects: shiftObjects(objects, -x, -y) };
}
