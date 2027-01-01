// src/components/results/MemberDetailDrawing.jsx
// Picks the reinforcement drawing for engine/member_detailing.py data:
//   kind "panel"      one- / two-way slab      -> SlabDetailDrawing
//   kind "elevation"  continuous slab (slab)   -> SlabDetailDrawing
//                     continuous beam          -> BeamDetailDrawing
//   kind "column"                              -> ColumnDetailDrawing
import React from "react";
import SlabDetailDrawing from "./SlabDetailDrawing";
import BeamDetailDrawing from "./BeamDetailDrawing";
import ColumnDetailDrawing from "./ColumnDetailDrawing";

export default function MemberDetailDrawing({ det }) {
  const g = det?.drawing;
  if (!g) return null;
  if (g.kind === "column") return <ColumnDetailDrawing g={g} />;
  if (g.kind === "panel" || g.slab) return <SlabDetailDrawing g={g} />;
  return <BeamDetailDrawing det={det} />;
}
