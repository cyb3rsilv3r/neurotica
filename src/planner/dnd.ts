// ─────────────────────────────────────────────────────────────
// Tiny drag-and-drop engine for StrucDoist (pointer events, so the
// same code serves touch, mouse and pen).
//  • Mouse: drag starts after moving 5px.
//  • Touch/pen: long-press (300ms) without moving starts the drag,
//    so normal scrolling and panel swipes keep working.
//  • Drop targets are elements with data-drop="<id>", registered with
//    useDropTarget(). The target under the pointer gets hover() calls
//    (to draw a preview) and drop() on release.
//  • Elements registered with useAutoScroll() scroll when the pointer
//    is near their top/bottom edge during a drag.
// ─────────────────────────────────────────────────────────────
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Item, Undo } from './model';

export interface Payload {
  item: Pick<Item, 'kind' | 'id' | 'title' | 'color' | 'icon' | 'locked'>;
  dur: number;          // minutes, for timeline previews
  grabMin?: number;     // where inside a timeline block it was grabbed
  from: 'inbox' | 'agenda' | 'timeline' | 'drawer';
}
export interface DropTarget {
  accepts: (p: Payload) => boolean;
  hover?: (p: Payload, x: number, y: number) => void;
  leave?: () => void;
  drop: (p: Payload, x: number, y: number) => { undo: Undo; label: string } | void;
}

interface DragState { payload: Payload | null; x: number; y: number; over: string | null }
let state: DragState = { payload: null, x: 0, y: 0, over: null };
const subs = new Set<() => void>();
const set = (p: Partial<DragState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useDrag = () => useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => state);
export const isDragging = () => !!state.payload;

const targets = new Map<string, DropTarget>();
const scrollers = new Set<HTMLElement>();
let onDropped: ((r: { undo: Undo; label: string }) => void) | null = null;
export const setDropHandler = (fn: typeof onDropped) => { onDropped = fn; };

export function useDropTarget(id: string, t: DropTarget) {
  const ref = useRef(t); ref.current = t;
  useEffect(() => {
    targets.set(id, { accepts: (p) => ref.current.accepts(p), hover: (p, x, y) => ref.current.hover?.(p, x, y), leave: () => ref.current.leave?.(), drop: (p, x, y) => ref.current.drop(p, x, y) });
    return () => { targets.delete(id); };
  }, [id]);
}
export function useAutoScroll(el: React.RefObject<HTMLElement | null>) {
  useEffect(() => { const e = el.current; if (!e) return; scrollers.add(e); return () => { scrollers.delete(e); }; }, [el]);
}

function targetAt(x: number, y: number): string | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const id = (el as HTMLElement).dataset?.drop;
    if (id && targets.has(id) && state.payload && targets.get(id)!.accepts(state.payload)) return id;
  }
  return null;
}

function move(x: number, y: number) {
  const over = targetAt(x, y);
  if (state.over && state.over !== over) targets.get(state.over)?.leave?.();
  set({ x, y, over });
  if (over && state.payload) targets.get(over)!.hover?.(state.payload, x, y);
}

let raf = 0;
function autoscrollLoop() {
  if (!state.payload) { raf = 0; return; }
  const { x, y } = state;
  let moved = false;
  for (const el of scrollers) {
    const r = el.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top - 20 || y > r.bottom + 20) continue;
    const edge = 56;
    const dy = y < r.top + edge ? -Math.ceil((r.top + edge - y) / 4) : y > r.bottom - edge ? Math.ceil((y - (r.bottom - edge)) / 4) : 0;
    if (dy) { el.scrollTop += Math.max(-24, Math.min(24, dy)); moved = true; }
  }
  if (moved) move(x, y);
  raf = requestAnimationFrame(autoscrollLoop);
}

const blockTouch = (e: TouchEvent) => { if (state.payload) e.preventDefault(); };

function begin(p: Payload, x: number, y: number) {
  set({ payload: p, x, y, over: null });
  document.addEventListener('touchmove', blockTouch, { passive: false });
  document.body.style.userSelect = 'none';
  navigator.vibrate?.(12);
  move(x, y);
  if (!raf) raf = requestAnimationFrame(autoscrollLoop);
}
function finish(x: number, y: number, cancel = false) {
  const p = state.payload; const over = cancel ? null : targetAt(x, y);
  if (state.over) targets.get(state.over)?.leave?.();
  set({ payload: null, over: null });
  document.removeEventListener('touchmove', blockTouch);
  document.body.style.userSelect = '';
  if (p && over) { const r = targets.get(over)!.drop(p, x, y); if (r) onDropped?.(r); }
}

/** Spread onto any draggable element: <div {...dragSource(() => payload)}> */
export function dragSource(get: () => Payload | null, opts: { onTap?: () => void } = {}) {
  return {
    onPointerDown(e: React.PointerEvent) {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('[data-nodrag]')) return;
      const p = get(); if (!p || p.item.locked) return;
      const sx = e.clientX, sy = e.clientY, touch = e.pointerType !== 'mouse';
      let started = false; let timer = 0; let cx = sx, cy = sy;
      const start = () => { started = true; begin(p, cx, cy); };
      if (touch) timer = window.setTimeout(start, 300);
      const mv = (ev: PointerEvent) => {
        cx = ev.clientX; cy = ev.clientY;
        if (started) { ev.preventDefault(); move(cx, cy); return; }
        const dist = Math.hypot(cx - sx, cy - sy);
        if (touch && dist > 8) cleanup();               // it's a scroll/swipe, not a drag
        else if (!touch && dist > 5) start();
      };
      const up = (ev: PointerEvent) => {
        const wasStarted = started; cleanup();
        if (wasStarted) finish(ev.clientX, ev.clientY);
        else if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) opts.onTap?.();
      };
      const cancel = () => { const s = started; cleanup(); if (s) finish(cx, cy, true); };
      const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') cancel(); };
      function cleanup() {
        clearTimeout(timer);
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', key);
      }
      window.addEventListener('pointermove', mv, { passive: false }); window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel); window.addEventListener('keydown', key);
    },
    onContextMenu(e: React.MouseEvent) { if (e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType !== 'mouse') e.preventDefault(); },
    style: { WebkitTouchCallout: 'none' } as React.CSSProperties,
  };
}
