export const EXPORT_GRIDS = {
  print: { include: true, color: "#45413c", opacity: 24, width: 1 },
  vtt: { include: false, color: "#808080", opacity: 30, width: 1 },
  "vtt-grid": { include: true, color: "#777777", opacity: 32, width: 1 },
};

export function exportScene(project, settings) {
  const { include, color, opacity, width } = settings;
  return { ...project, grid: { ...project.grid, color, opacity, width },
    visibility: { ...project.visibility, grid: include } };
}
