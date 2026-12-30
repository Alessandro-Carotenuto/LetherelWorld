const DETAIL_SHEET = "media/tavolo/mappe/battlemaps/asset-propri/elementi/dettagli-suolo-varianti-2x2.png";
const TRACK_SHEET = "media/tavolo/mappe/battlemaps/asset-propri/elementi/impronte-stivale-varianti-2x2.png";

export const DETAILS = {
  frost: { label: "Brina", frame: 0, size: [.85, 1.25], opacity: .58 },
  gravel: { label: "Ghiaia", frame: 1, size: [.72, 1.10], opacity: .84 },
  crack: { label: "Crepe", frame: 2, size: [.86, 1.28], opacity: .78 },
  track: { label: "Impronte", frame: 3, size: [.62, .83], opacity: .79 },
};

export const DEFAULT_LIGHT = { color: "#ffc277", radius: 3, intensity: 56 };
export const LIGHT_RADIUS = { min: .5, max: 12, step: .25 };

export const detailAsset = (kind, step) => kind === "track" && step !== undefined
  ? `${TRACK_SHEET}#${step}` : `${DETAIL_SHEET}#${DETAILS[kind].frame}`;

const round = value => Math.round(value * 100) / 100;
export const roundTilePoint = ({ x, y }) => ({ x: round(x), y: round(y) });

export function detailMark(kind, tile, angle, random = Math.random) {
  const [min, max] = DETAILS[kind].size;
  const offset = kind === "track" ? .16 : .44;
  return {
    kind, ...roundTilePoint({
      x: tile.x + .5 + (random() - .5) * offset,
      y: tile.y + .5 + (random() - .5) * offset,
    }),
    size: round(min + (max - min) * random()),
    angle: kind === "track" ? angle : Math.floor(random() * 360),
  };
}

export function trackHeading(from, to) {
  return (Math.round(Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI) + 450) % 360;
}
