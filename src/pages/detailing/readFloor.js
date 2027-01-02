// Read one uploaded plan into the parts of a floor it fills in.
import { detailingAPI } from "../../services/api";
import { LABELS, fromRead } from "./floorModel";

export async function readFloor(file, layers = null, page = null) {
  const r = await detailingAPI.readGa(file, layers, page);
  const w = r.panels.flatMap((p) => Object.values(p.bw)).filter(Boolean).sort((a, b) => a - b);
  return {
    file, run: null, panels: fromRead(r),
    ga: { file: file.name, drawing: r.drawing, layers: r.layers, grids: r.grids, columns: r.columns, warnings: r.warnings, pages: r.pages, page: r.page },
    floor: { ...(r.thickness_mm ? { thickness: String(r.thickness_mm) } : {}), ...(w.length ? { beamWidth: String(w[Math.floor(w.length / 2)]) } : {}) },
  };
}

// "02 first-floor GA.dxf" -> "First floor"
export function labelFromName(name) {
  const t = name.toLowerCase().replace(/[^a-z0-9]+/g, " ");
  const ORD = { "1st": "First floor", "2nd": "Second floor", "3rd": "Third floor", "4th": "Fourth floor", "5th": "Fifth floor", "6th": "Sixth floor" };
  return LABELS.find((l) => t.includes(l.toLowerCase().split(" ")[0])) || ORD[Object.keys(ORD).find((k) => t.includes(k))] || null;
}
