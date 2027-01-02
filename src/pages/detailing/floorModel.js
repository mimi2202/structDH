// The floor being detailed: panels in mm (y upwards) on their beam centre lines.
import { getSettings } from "../../utils/appSettings";

export const SIDES = ["left", "right", "top", "bottom"];
export const BARS = [8, 10, 12, 16, 20, 25];

export const lx = (p) => Math.round(Math.min(p.x1 - p.x0, p.y1 - p.y0));
export const ly = (p) => Math.round(Math.max(p.x1 - p.x0, p.y1 - p.y0));
export const isDetailed = (p) => !p.void && !!p.bar;

export const newFloor = () => ({ thickness: "150", cover: "25", concrete: getSettings().concreteGrade || "C25/30", steel: getSettings().steelGrade || "B500", distBar: 10, distSpacing: "300", beamWidth: "230" });

export const fromRead = (r) => r.panels.map((p) => ({ id: p.id, name: p.name, x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, bw: p.bw, void: p.void, rect: p.rect, cantilever: "auto", bar: null, short: "", long: "" }));

const num = (v) => (v === "" || v == null ? null : Number(v));

export function payload(floor, panels) {
  return {
    floor: { thickness_mm: num(floor.thickness), cover_mm: num(floor.cover), fck: Number(floor.concrete.slice(1, 3)), fyk: Number(floor.steel.slice(1, 4)), dist_bar_mm: floor.distBar, dist_spacing_mm: num(floor.distSpacing) },
    panels: panels.map((p) => ({
      id: p.id, name: p.name, x0: p.x0, y0: p.y0, x1: p.x1, y1: p.y1, void: p.void, cantilever: p.cantilever,
      beam_widths: p.bw, ...(isDetailed(p) ? { bar_mm: p.bar, short_spacing_mm: num(p.short), long_spacing_mm: num(p.long) } : {}),
    })),
  };
}

// every detailed panel has both spacings, and the floor's numbers are filled in
export function missing(floor, panels) {
  if (![floor.thickness, floor.cover, floor.distSpacing].every((v) => Number(v) > 0)) return "Fill in the slab thickness, cover and distribution bar spacing.";
  const d = panels.filter(isDetailed);
  if (!d.length) return "Select a panel, then give it a bar size and spacings.";
  const bad = d.filter((p) => !(Number(p.short) >= 50 && Number(p.long) >= 50));
  return bad.length ? `Enter both spacings (50 mm or more) for ${bad.map((p) => p.name).join(", ")}.` : "";
}

// Moving a panel's side moves the whole beam line: every panel side on it goes along.
export function resize(panels, id, axis, size) {
  const p = panels.find((q) => q.id === id), [lo, hi] = axis === "x" ? ["x0", "x1"] : ["y0", "y1"];
  // plans read from the top left: the right-hand / lower line moves
  const k = axis === "x" ? hi : lo, old = p[k], now = axis === "x" ? p[lo] + size : p[hi] - size;
  return panels.map((q) => {
    const n = { ...q };
    [lo, hi].forEach((e) => { if (Math.abs(q[e] - old) < 30) n[e] = now; });
    return n;
  });
}

export const scaleAll = (panels, f) => panels.map((p) => ({ ...p, x0: p.x0 * f, x1: p.x1 * f, y0: p.y0 * f, y1: p.y1 * f, bw: Object.fromEntries(SIDES.map((s) => [s, Math.round(p.bw[s] * f)])) }));

// ---- a job: one building and its floors, lowest first
export const LABELS = ["Foundation", "Basement", "Ground floor", "First floor", "Second floor", "Third floor", "Fourth floor", "Fifth floor", "Sixth floor", "Seventh floor", "Eighth floor", "Ninth floor", "Tenth floor", "Roof"];
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const rank = (label) => {
  const t = label.trim().toLowerCase(), i = LABELS.findIndex((l) => t.startsWith(l.toLowerCase()));
  if (i >= 0) return i;
  const n = t.match(/^(?:level|floor)\s*(\d+)|^(\d+)(?:st|nd|rd|th)\b/);
  return n ? 2 + Number(n[1] || n[2]) : /roof/.test(t) ? 99 : /found|raft/.test(t) ? 0 : null;
};
// known levels are kept in building order; other names stay where they are
export function inOrder(floors) {
  const known = floors.filter((f) => rank(f.label) != null).sort((a, b) => (a.label === "Roof" ? 99 : rank(a.label)) - (b.label === "Roof" ? 99 : rank(b.label)));
  return floors.map((f) => (rank(f.label) == null ? f : known.shift()));
}
export const isFoundation = (label) => rank(label) === 0;
export function nextLabel(floors) {
  const has = floors.map((f) => rank(f.label)).filter((r) => r != null && r < 13);
  const from = has.length ? Math.max(...has) + 1 : 2;
  return LABELS.slice(from === 1 ? 2 : from).find((l) => !floors.some((f) => f.label === l)) || `Floor ${floors.length + 1}`;
}
export const newFloorOf = (label, settings) => ({ id: uid(), label, floor: settings || newFloor(), ga: null, file: null, panels: [], run: null });
// the same layout and bars on another level (typical floors)
export const copyFloor = (f, label) => ({ ...f, id: uid(), label, panels: f.panels.map((p) => ({ ...p, bw: { ...p.bw } })), run: null });
export const newJob = (user) => ({ id: `job-${uid()}`, user, name: "New building", project: "", created: Date.now(), floors: [newFloorOf("Ground floor")], saved: null });

export const floorKey = (f) => JSON.stringify(payload(f.floor, f.panels));
export const isCurrent = (f) => !!f.run && f.run.key === floorKey(f);
export const steelOf = (f) => f.run?.det.summary.by_diameter.reduce((t, e) => t + e.mass_kg, 0) || 0;
// what "saved" is compared with: everything you can change or produce
export const jobKey = (j) => JSON.stringify([j.name, j.project, j.floors.map((f) => [f.label, floorKey(f), f.run?.id || null, f.ga?.file || null])]);

const MAX_SAVE = 1.9 * 1024 * 1024;      // the server takes designs up to 2 MB
const r1 = (v) => (typeof v === "number" ? Math.round(v) : v);
// the job as it is stored in Saved Designs: without the uploaded file, and if it
// is too large without the background lines of the largest drawings (the
// panels, grids, columns and results are always kept)
export function packJob(job) {
  const out = { ...job, saved: null, floors: job.floors.map((f) => ({ ...f, file: null, ga: f.ga && { ...f.ga, drawing: f.ga.drawing && { ...f.ga.drawing, circles: f.ga.drawing.circles.map((c) => c.map(r1)), ...(f.ga.drawing.lines ? { lines: f.ga.drawing.lines.map((l) => l.slice(0, 4).map(r1)), texts: f.ga.drawing.texts.map((t) => t.map(r1)) } : {}) } } })) };
  const size = (v) => JSON.stringify(v).length;
  let dropped = 0;
  while (size(out) > MAX_SAVE) {
    const big = out.floors.filter((f) => f.ga?.drawing).sort((a, b) => size(b.ga.drawing) - size(a.ga.drawing))[0];
    if (!big) throw new Error("This building is too large to save as one. Split its floors over two buildings.");
    big.ga = { ...big.ga, drawing: null }; dropped += 1;
  }
  return { job: out, dropped };
}
