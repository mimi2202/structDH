// Colours, font and small helpers of the reinforcement drawings (cad.jsx).
export const FONT = "Verdana, 'DejaVu Sans', Geneva, sans-serif";
export const C = { blue: "#0000ff", red: "#ff0000", green: "#0b5d0b", magenta: "#ff00ff", cyan: "#00d5e0", grey: "#7f7f7f", black: "#000000", bubble: "#1e90ff", lime: "#22c55e" };

// "16-Y8-11-300 (B)" (designs saved before the callouts changed) -> "16Y8-11-300B"
export const slabLabel = (s = "") => s.replace(/^(\d+)-(?=[YT]\d)/, "$1").replace(/ \((B|T)\)$/, "$1");
// beams carry no layer letter: "2-Y16-04 (T)" -> "2Y16-04"
export const beamLabel = (s = "") => s.replace(/^(\d+)-(?=[YT]\d)/, "$1").replace(/ \((B|T)\)$/, "");

// at most `cap` of the n positions x1, x1 + s, ... <= x2
export const steps = (x1, x2, s, cap = 60) => {
  if (!(s > 0) || x2 < x1) return [];
  const n = Math.floor((x2 - x1) / s + 1e-9) + 1, q = Math.max(1, Math.ceil(n / cap));
  return Array.from({ length: Math.ceil(n / q) }, (_, i) => x1 + i * q * s);
};
export const mm = (v) => `${Math.round(v)}`;
