// Moving round a drawing as in a CAD program: the wheel zooms at the pointer,
// holding the wheel down (or dragging) moves the sheet, double-clicking the wheel
// fits it again. On a touch screen: two fingers.
import { useEffect, useRef } from "react";

const DRAG = 5;          // px: less than this is a click

// act: { zoom(factor, clientX, clientY), pan(dx, dy), fit() }; drag: the left button moves it too;
// wheel: "always", or "click" = only after the drawing was clicked (so a long page still scrolls)
export default function usePanZoom(ref, act, { drag = true, wheel = "always" } = {}) {
  const now = useRef({});
  useEffect(() => { now.current = { act, drag, wheel }; });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const at = new Map();
    let moving = null, dragged = false, lastMiddle = 0, active = false;
    const onWheel = (e) => {
      if (now.current.wheel !== "always" && !active && !e.ctrlKey) return;
      e.preventDefault();
      const d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      now.current.act.zoom(Math.exp(-Math.max(-200, Math.min(200, d)) * 0.0018), e.clientX, e.clientY);
    };
    const down = (e) => {
      active = true;
      at.set(e.pointerId, [e.clientX, e.clientY]);
      dragged = false;
      if (e.button === 1) {
        e.preventDefault();
        if (e.timeStamp - lastMiddle < 350) now.current.act.fit();
        lastMiddle = e.timeStamp;
      }
      moving = e.button === 1 || (e.button === 0 && now.current.drag) ? { id: e.pointerId, middle: e.button === 1, x: e.clientX, y: e.clientY } : null;
    };
    const move = (e) => {
      const was = at.get(e.pointerId);
      if (!was) return;
      if (at.size === 2) {
        const [o] = [...at].filter(([id]) => id !== e.pointerId).map(([, p]) => p), to = [e.clientX, e.clientY];
        const a = Math.hypot(was[0] - o[0], was[1] - o[1]), b = Math.hypot(to[0] - o[0], to[1] - o[1]);
        now.current.act.pan((to[0] - was[0]) / 2, (to[1] - was[1]) / 2);
        if (a > 10 && b > 10) now.current.act.zoom(b / a, (to[0] + o[0]) / 2, (to[1] + o[1]) / 2);
        dragged = true;
      } else if (moving?.id === e.pointerId) {
        if (!moving.on && Math.hypot(e.clientX - moving.x, e.clientY - moving.y) < (moving.middle ? 1 : DRAG)) return;
        if (!moving.on) { moving.on = true; dragged = true; el.setPointerCapture(e.pointerId); el.style.cursor = "grabbing"; }
        now.current.act.pan(e.clientX - was[0], e.clientY - was[1]);
      }
      at.set(e.pointerId, [e.clientX, e.clientY]);
    };
    const up = (e) => { at.delete(e.pointerId); if (moving?.id === e.pointerId) moving = null; el.style.cursor = ""; };
    const leave = (e) => { if (e.pointerType === "mouse" && !moving) active = false; };
    const click = (e) => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } };
    const noScroll = (e) => { if (e.button === 1) e.preventDefault(); };          // the browser's own wheel-button scrolling
    const on = [["wheel", onWheel, { passive: false }], ["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["pointerleave", leave], ["click", click, true], ["mousedown", noScroll]];
    on.forEach(([n, f, o]) => el.addEventListener(n, f, o));
    return () => on.forEach(([n, f, o]) => el.removeEventListener(n, f, o));
  }, [ref]);
}
