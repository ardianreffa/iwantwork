"use client";

/**
 * Edit on the page: page 1 of the SAME PDF (drawn with pdf.js on a canvas, at a known scale)
 * with handles laid over it at the exact point positions. Shapes (FreeShape) can be added, moved,
 * resized, recoloured, made more or less transparent and deleted; the QR code can be moved
 * (Place). Every drop writes the OpenUI Lang program, the reader checks it (grid, margins,
 * readability), and the PDF is drawn again from it, so the page shown is the page downloaded.
 *
 * Moving is instant: the canvas is the page WITHOUT the free shapes and the QR code (PdfPreview
 * `bare`), and those are drawn here as HTML at the same point geometry: the shapes in a layer
 * UNDER the (transparent) canvas, as in the PDF where they are drawn first and every text,
 * photo and panel lies on top; the QR code in a layer above it. Nothing waits for the PDF; it is
 * redrawn after the drop and only the page text can change then (the QR's old gap closes).
 */
import { useEffect, useRef, useState } from "react";

import { blend, contrast, FREE_KINDS, type FreeKind, freePrims, readableOn, TEXT_INK, type FreeShapeT, inMargin, LAYOUT_PAD, GRID, MAX_ALL_SHAPES, opacityCap, worstContrast, PAGE_PT, PLACE_LAYOUTS, PLACE_WHY, QR_SIZE, qrBox, styleFromProgram } from "@/lib/ai-style";
import { commit, type Editable, undo, useDesignUi, useEditable } from "@/lib/design-edit";
import { qrPath } from "@/lib/qr-path";
import { fixedSections, withMovable } from "@/lib/section-lock";
import { useApp } from "@/lib/store";
import { useCvLabels } from "@/lib/use-doc-props";

import { AdjustNotes, HistoryButtons } from "./design-editor";

type Box = { x: number; y: number; w: number; h: number };
type Geo = { scale: number; W: number; H: number; texts: (Box & { s: string })[]; qr: Box | null; name: Box | null; photo: Box | null; sections: (Box & { key: string })[] };
type Block = "name" | "photo";
const MARK_URL: Record<Block, string> = { name: "https://iwantwork.app/editor#name", photo: "https://iwantwork.app/editor#photo" };
/** gx / gy: where a guide line caught the box (points); guides: the lines to draw while dragging. */
type Drag = { what: "shape" | "qr" | Block; i: number; mode: "move" | "size"; sx: number; sy: number; orig: Box; dx: number; dy: number; gx?: number; gy?: number; guides?: { v: number[]; h: number[] } };
/** Guide lines catch within this many screen pixels (Alt switches them off while dragging). */
const CATCH_PX = 6;

const KIND_NAMES: Record<FreeKind, [string, string]> = {
  circle: ["Circle", "Lingkaran"],
  "corner-block": ["Block", "Blok sudut"],
  line: ["Line", "Garis"],
  band: ["Ribbon", "Pita"],
  "dot-grid": ["Dots", "Titik-titik"],
};

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

/** A new shape, placed where each kind looks natural (the reader keeps it readable). */
function newShape(kind: FreeKind, s: Editable): FreeShapeT {
  const { w: W } = PAGE_PT.a4;
  const pad = LAYOUT_PAD[s.layout];
  const c = s.accent;
  if (kind === "circle") return { kind, x: W - 140, y: 20, w: 96, h: 96, color: c, opacity: 0.2 };
  if (kind === "line") return { kind, x: pad.l, y: Math.max(4, pad.t - 12), w: 200, h: 2, color: c, opacity: 1 };
  if (kind === "band") return { kind, x: 0, y: 0, w: W, h: Math.max(8, pad.t - 16), color: c, opacity: 1 };
  if (kind === "dot-grid") return { kind, x: W - 140, y: 120, w: 100, h: 60, color: c, opacity: 0.3 };
  return { kind, x: 0, y: 0, w: 120, h: Math.max(8, pad.t - 12), color: c, opacity: 1 };
}

/** A small icon for each kind of shape, one size and stroke for all (the "Add a shape" buttons). */
function KindIcon({ kind }: { kind: FreeKind }) {
  const p = { fill: "currentColor", stroke: "none" } as const;
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden focusable="false" style={{ flex: "none" }} data-icon={kind}>
      {kind === "circle" && <circle cx="8" cy="8" r="6" {...p} />}
      {kind === "corner-block" && <path d="M1 1h8v5h-3v3h-5z" {...p} />}
      {kind === "line" && <rect x="1" y="7" width="14" height="2" rx="1" {...p} />}
      {kind === "band" && <rect x="1" y="4.5" width="14" height="7" rx="3.5" {...p} />}
      {kind === "dot-grid" && [3, 8, 13].flatMap((x) => [3, 8, 13].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" {...p} />))}
    </svg>
  );
}

/** What the page shows for a shape at a box: the PDF's own primitives (points) as HTML, relative to the box. */
function ShapeVisual({ f, b, k, i }: { f: FreeShapeT; b: Box; k: number; i: number }) {
  const prims = freePrims({ ...f, ...b });
  return (
    <div data-testid={`shape-vis-${i}`} data-box={`${b.x},${b.y},${b.w},${b.h}`} style={{ position: "absolute", left: b.x * k, top: b.y * k, width: b.w * k, height: Math.max(b.h, f.kind === "line" ? 1 : 0) * k, pointerEvents: "none" }}>
      {prims.map((x, j) =>
        x.type === "rect" ? (
          <div key={j} style={{ position: "absolute", left: (x.x - b.x) * k, top: (x.y - b.y) * k, width: x.w * k, height: x.h * k, background: x.fill, borderRadius: (x.r ?? 0) * k, opacity: f.opacity }} />
        ) : (
          <div key={j} style={{ position: "absolute", left: (x.cx - x.r - b.x) * k, top: (x.cy - x.r - b.y) * k, width: x.r * 2 * k, height: x.r * 2 * k, borderRadius: "50%", background: x.fill, opacity: f.opacity }} />
        ),
      )}
    </div>
  );
}

/** The QR block (label + code) as HTML: same encoder, same size, same label as the PDF's. */
function QrVisual({ href, label, b, k, dark, size }: { href: string; label: string; b: Box; k: number; dark: boolean; size: number }) {
  const { n, d } = qrPath(href);
  const tile = dark ? 4 : 0;
  return (
    <div data-testid="qr-vis" data-box={`${b.x},${b.y},${b.w},${b.h}`} style={{ position: "absolute", left: b.x * k, top: b.y * k, width: b.w * k, height: b.h * k, pointerEvents: "none" }}>
      <div style={{ height: QR_LABEL_H * k, fontSize: 6.5 * k, lineHeight: `${8 * k}px`, letterSpacing: 0.6 * k, color: dark ? "#b9c3d1" : "#151515", fontFamily: "var(--font-sans, sans-serif)", whiteSpace: "nowrap", overflow: "hidden" }}>{label.toUpperCase()}</div>
      <div style={{ background: dark ? "#fff" : undefined, padding: tile * k, width: (size + tile * 2) * k, height: (size + tile * 2) * k, boxSizing: "border-box" }}>
        <svg width={size * k} height={size * k} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" style={{ display: "block" }}>
          <path d={d} fill="#151515" />
        </svg>
      </div>
    </div>
  );
}
const QR_LABEL_H = 12;

/* ---- zoom: 100% = the page at real size on screen (A4 = 793.7 CSS px wide); 50-200% ---- */
const PX_W = (PAGE_PT.a4.w * 96) / 72;
const PX_H = (PAGE_PT.a4.h * 96) / 72;
export const ZOOM_STEPS = [50, 75, 100, 125, 150, 175, 200];
type Zoom = { mode: "pct" | "width" | "fit"; pct: number };
const ZOOM_KEY = "iwantwork-editor-zoom";
function readZoom(): Zoom {
  try {
    const z = JSON.parse(localStorage.getItem(ZOOM_KEY) || "null") as Zoom | null;
    if (z && ["pct", "width", "fit"].includes(z.mode) && Number.isFinite(z.pct)) return { mode: z.mode, pct: Math.max(50, Math.min(200, Math.round(z.pct))) };
  } catch {
    /* no saved choice */
  }
  return { mode: "width", pct: 100 };
}

export function PageEditor({ blob, busy = false, busyLabel = "", qr = null, lead = null }: { blob: Blob | null; busy?: boolean; busyLabel?: string; qr?: { href: string; label: string } | null; lead?: React.ReactNode }) {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const { shown, style } = useEditable();
  const selected = useDesignUi((s) => s.selected);
  const select = useDesignUi((s) => s.select);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [geo, setGeo] = useState<Geo | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // the latest pointer position (a drop can come before React has drawn the last move)
  const live = useRef<Drag | null>(null);
  const [err, setErr] = useState(false);
  // a shape the reader refused (should not happen; shown instead of doing nothing)
  const [addFailed, setAddFailed] = useState<{ kind: FreeKind; why: string } | null>(null);
  const fullName = useApp((s) => s.profile.fullName);
  const headline = useApp((s) => s.cv?.headline ?? "");
  // name / photo moving: the copied pixels (and the empty place they left), the place being checked, a refusal
  const [ghost, setGhost] = useState<{ what: Block; src: string; box: Box; from: Box } | null>(null);
  const [pending, setPending] = useState<{ what: Block; blob: Blob | null } | null>(null);
  const [refused, setRefused] = useState<{ what: Block; over: string } | null>(null);
  // dragging a section by its heading: which one, the pointer's y on the page (points), where it would land
  const [secDrag, setSecDrag] = useState<{ key: string; y: number; target: { key: string; after: boolean } | null } | null>(null);
  const [secNote, setSecNote] = useState("");
  const updateCv = useApp((s) => s.updateCv);
  // clicking text on the page picks what the toolbar formats; a thin outline marks the clicked text
  const setTextTarget = useDesignUi((s) => s.setTextTarget);
  const [hiAt, setHiAt] = useState<{ x: number; y: number } | null>(null);
  const labels = useCvLabels();
  // zoom (saved in this browser) and the room the column gives the page
  const [zoom, setZoomState] = useState<Zoom>(readZoom);
  const [room, setRoom] = useState({ w: 780, h: 700 });
  const toolbar = useRef<HTMLDivElement>(null);
  const setZoom = (z: Zoom) => {
    setZoomState(z);
    try {
      localStorage.setItem(ZOOM_KEY, JSON.stringify(z));
    } catch {
      /* not saved */
    }
  };
  useEffect(() => {
    const col = wrap.current?.closest(".sticky") as HTMLElement | null;
    if (!col) return;
    const measure = () => setRoom({ w: col.clientWidth, h: col.clientHeight - (toolbar.current?.offsetHeight ?? 0) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(col);
    if (toolbar.current) ro.observe(toolbar.current);
    return () => ro.disconnect();
  }, []);
  const widthPct = (room.w / PX_W) * 100;
  const fitPct = Math.min(widthPct, ((room.h - 16) / PX_H) * 100);
  const pct = zoom.mode === "pct" ? zoom.pct : zoom.mode === "width" ? Math.max(50, Math.min(200, widthPct)) : Math.max(25, Math.min(200, fitPct));
  const stageW = Math.round((PX_W * pct) / 100);

  // page 1 of the PDF on the canvas; text boxes and the QR's link box (in points) for the overlay
  useEffect(() => {
    if (!blob || !canvas.current || !wrap.current) return;
    let gone = false;
    const cv = canvas.current;
    const width = stageW;
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
        const page = await doc.getPage(1);
        const vp1 = page.getViewport({ scale: 1 });
        const scale = width / vp1.width;
        const dpr = window.devicePixelRatio || 1;
        const vp = page.getViewport({ scale: scale * dpr });
        const off = document.createElement("canvas");
        off.width = Math.round(vp.width);
        off.height = Math.round(vp.height);
        // transparent paper: the shapes are HTML under this canvas, exactly where the PDF draws them (first, below everything)
        await page.render({ canvas: off, canvasContext: off.getContext("2d")!, viewport: vp, background: "rgba(0,0,0,0)" }).promise;
        const items = (await page.getTextContent()).items as { str?: string; transform: number[]; width: number; height: number }[];
        const texts = items
          .filter((i) => i.str && i.str.trim())
          .map((i) => {
            const h = i.height || Math.hypot(i.transform[2], i.transform[3]);
            return { s: i.str!, x: i.transform[4], y: vp1.height - i.transform[5] - h * 0.8, w: i.width, h: h * 1.0 };
          });
        const anns = (await page.getAnnotations()) as { subtype: string; rect: number[]; url?: string }[];
        // the name block and the photo carry an invisible link in the editor's view (see Mark in cv-document)
        const markBox = (url: string) => {
          const a = anns.find((x) => x.subtype === "Link" && x.url === url);
          return a ? { x: a.rect[0], y: vp1.height - a.rect[3], w: a.rect[2] - a.rect[0], h: a.rect[3] - a.rect[1] } : null;
        };
        const links = anns.filter((a: { subtype: string; rect: number[] }) => a.subtype === "Link" && Math.abs(a.rect[2] - a.rect[0] - (a.rect[3] - a.rect[1])) < 1 && a.rect[2] - a.rect[0] > 40) as { rect: number[] }[];
        const r = links[0]?.rect;
        if (gone) return;
        cv.width = off.width;
        cv.height = off.height;
        cv.getContext("2d")!.drawImage(off, 0, 0);
        setGeo({ scale, W: vp1.width, H: vp1.height, texts, qr: r ? { x: r[0], y: vp1.height - r[3], w: r[2] - r[0], h: r[3] - r[1] } : null, name: markBox(MARK_URL.name), photo: markBox(MARK_URL.photo), sections: anns.filter((x) => x.subtype === "Link" && x.url?.startsWith("https://iwantwork.app/editor#section-")).map((a) => ({ key: a.url!.split("#section-")[1], x: a.rect[0], y: vp1.height - a.rect[3], w: a.rect[2] - a.rect[0], h: a.rect[3] - a.rect[1] })) });
        setErr(false);
      } catch {
        if (!gone) setErr(true);
      }
    })();
    return () => {
      gone = true;
    };
  }, [blob, stageW]);

  // a new page picture: the copied pixels go; a just-placed name / photo is checked against the text
  useEffect(() => {
    if (!geo) return;
    const t = setTimeout(() => {
      if (!live.current) setGhost(null);
      if (!shown) return;
      // the block's own text, by what it says (not by where it is: after the page reflows, other text can
      // rise into the box): the words of the name and the job title for the name block; nothing for the photo
      const ownWords = [...fullName.split(/\s+/), ...headline.split(/\s+/)].map((w) => w.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "")).filter((w) => w.length > 1);
      const own = (b: Block, t: { s: string }) => {
        if (b !== "name") return false;
        const ws = t.s.toUpperCase().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
        return ws.length > 0 && ws.every((w) => ownWords.includes(w));
      };
      // the new page picture: does anything else overlap the placed block? (1 pt of slack for touching lines)
      const shrink = (b: Box): Box => ({ x: b.x + 1, y: b.y + 1, w: Math.max(0, b.w - 2), h: Math.max(0, b.h - 2) });
      const clashOf = (b: Block) => {
        const bx = geo[b];
        return bx ? geo.texts.find((t) => !own(b, t) && t.s.trim() && overlaps(shrink(bx), shrink(t))) : undefined;
      };
      if (!pending) {
        // placed by "Change with AI" (or restored): the same rule, back to the template's place when it covers text
        for (const b of ["name", "photo"] as Block[]) {
          const at = shown.places[b];
          if (!at || at.loose) continue;
          const over = clashOf(b);
          if (over) {
            const places = { ...shown.places };
            delete places[b];
            commit({ ...shown, places });
            setRefused({ what: b, over: over.s.trim().slice(0, 40) });
            return;
          }
        }
        return;
      }
      if (pending.blob === blob) return;
      setPending(null);
      if (!geo[pending.what]) return;
      const clash = clashOf(pending.what);
      // covering text is only allowed with Free design: otherwise back to where it was, with a note
      if (clash && !shown.places[pending.what]?.loose) {
        undo();
        setRefused({ what: pending.what, over: clash.s.trim().slice(0, 40) });
      }
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs for each new page picture
  }, [geo]);

  // arrow keys move the selected shape or the QR code by 1 point (Shift: 10); one Undo step per burst of presses
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!shown || !selected || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable || el.getAttribute("role") === "radio" || el.closest("[role=dialog]"))) return;
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      const { w: PW, h: PH } = PAGE_PT.a4;
      const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
      if (selected.kind === "shape") {
        const f = shown.free[selected.i];
        if (!f) return;
        e.preventDefault();
        commit({ ...shown, free: shown.free.map((x, j) => (j === selected.i ? { ...x, x: Math.round(clamp(x.x + dx, 0, PW - x.w)), y: Math.round(clamp(x.y + dy, 0, PH - x.h)) } : x)) }, 400);
      } else if (selected.kind === "name" || selected.kind === "photo") {
        const b = selected.kind;
        const cur = shown.places[b] ?? geo?.[b];
        if (!cur || !PLACE_LAYOUTS[b].includes(shown.layout)) return;
        e.preventDefault();
        const at = { x: Math.round(clamp(cur.x + dx, 0, PW - 40)), y: Math.round(clamp(cur.y + dy, 0, PH - 40)) };
        setPending({ what: b, blob });
        setRefused(null);
        commit({ ...shown, places: { ...shown.places, [b]: { ...at, ...(shown.places[b]?.loose && { loose: true }) } } }, 400);
      } else if (qr) {
        const at = shown.places.qr ?? (geo?.qr ? { x: geo.qr.x, y: geo.qr.y - QR_LABEL_H } : null);
        if (!at) return;
        e.preventDefault();
        commit({ ...shown, places: { ...shown.places, qr: { x: Math.round(at.x + dx), y: Math.round(at.y + dy) } } }, 400);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, selected, geo, qr, blob]);

  if (!shown) return null;
  const free = shown.free ?? [];
  const total = shown.shapes.length + free.length;
  const k = stageW / (geo?.W ?? PAGE_PT.a4.w);
  const qrLabelH = QR_LABEL_H;
  // the QR block (label + code): saved place, or where the template put it (from the PDF)
  const qrNow: Box | null = !qr ? null : shown.places.qr ? { ...shown.places.qr, ...qrBox(shown.layout) } : geo?.qr ? { x: geo.qr.x, y: geo.qr.y - qrLabelH, ...qrBox(shown.layout) } : null;

  const withDrag = (b: Box, what: Drag["what"], i: number, d: Drag | null = drag): Box => {
    if (!d || d.what !== what || d.i !== i) return b;
    const dx = d.dx / k;
    const dy = d.dy / k;
    const { w: PW, h: PH } = PAGE_PT.a4;
    const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
    // always wholly inside the page (the reader keeps the same rule)
    if (d.mode === "move") return { ...b, x: clamp(d.gx ?? d.orig.x + dx, 0, PW - b.w), y: clamp(d.gy ?? d.orig.y + dy, 0, PH - b.h) };
    return { ...b, w: clamp(d.orig.w + dx, 8, PW - b.x), h: clamp(d.orig.h + dy, what === "shape" && free[i]?.kind === "line" ? 1 : 8, PH - b.y) };
  };
  // free dragging lands on the 4 pt grid; a guide line or the arrow keys give exact points
  const snap = (n: number) => Math.round(n / GRID) * GRID;

  /** The section headings in the same column as this one (x close together), from the page picture. */
  function sameColumn(key: string) {
    const me = geo?.sections.find((x) => x.key === key);
    return me && geo ? geo.sections.filter((x) => Math.abs(x.x - me.x) < 40 && !locked.includes(x.key as never)) : [];
  }
  function secTarget(key: string, y: number) {
    const col = sameColumn(key).filter((x) => x.key !== key);
    if (!col.length) return null;
    const near = col.reduce((a, b) => (Math.abs(b.y + b.h / 2 - y) < Math.abs(a.y + a.h / 2 - y) ? b : a));
    return { key: near.key, after: y > near.y + near.h / 2 };
  }
  function secStart(e: React.PointerEvent, key: string) {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setSecNote("");
    const r = wrap.current!.getBoundingClientRect();
    setSecDrag({ key, y: (e.clientY - r.top) / k, target: null });
  }
  function secMove(e: React.PointerEvent) {
    if (!secDrag) return;
    const r = wrap.current!.getBoundingClientRect();
    const y = (e.clientY - r.top) / k;
    setSecDrag({ ...secDrag, y, target: secTarget(secDrag.key, y) });
  }
  /** Drop: the section moves before / after the heading it was dropped at (the order lives in the CV data). */
  function secEnd() {
    const d = secDrag;
    setSecDrag(null);
    if (!d?.target) return;
    const t = d.target;
    updateCv((cv) => {
      // only the sections that can move change places; the locked ones keep theirs
      const order = cv.order.filter((x) => x !== d.key && !locked.includes(x));
      const i = order.indexOf(t.key as never);
      if (i < 0) return cv;
      order.splice(t.after ? i + 1 : i, 0, d.key as never);
      return { ...cv, order: withMovable(cv.order, locked, order) };
    });
    setSecNote(L(`Moved “${labelOf(d.key)}” ${t.after ? "after" : "before"} “${labelOf(t.key)}”.`, `“${labelOf(d.key)}” dipindah ${t.after ? "sesudah" : "sebelum"} “${labelOf(t.key)}”.`));
  }
  const locked = fixedSections(shown?.layout ?? "");
  const labelOf = (key: string) => (labels as Record<string, string>)[key] ?? key;
  /** Where the name block / photo is now (from the PDF), if this layout lets it move. */
  function blockNow(b: Block): Box | null {
    if (!shown || !PLACE_LAYOUTS[b].includes(shown.layout)) return null;
    return geo?.[b] ?? null;
  }
  /** The pixels of a box of the page picture, as an image (moves with the pointer while the PDF is redrawn). */
  function snapshot(b: Box) {
    const cv = canvas.current!;
    const sx = cv.width / (geo?.W ?? PAGE_PT.a4.w);
    const off = document.createElement("canvas");
    off.width = Math.max(1, Math.round(b.w * sx));
    off.height = Math.max(1, Math.round(b.h * sx));
    off.getContext("2d")!.drawImage(cv, b.x * sx, b.y * sx, b.w * sx, b.h * sx, 0, 0, off.width, off.height);
    return off.toDataURL();
  }
  /** Writes Place("name"/"photo", x, y); once the PDF is redrawn the new place is checked against the text. */
  function placeBlock(b: Block, at: { x: number; y: number }, from: Box, wait = 0) {
    if (!shown) return;
    const loose = shown.places[b]?.loose;
    setGhost((g) => (g && g.what === b ? { ...g, box: { ...from, x: at.x, y: at.y } } : g));
    setPending({ what: b, blob: blob });
    setRefused(null);
    commit({ ...shown, places: { ...shown.places, [b]: { ...at, ...(loose && { loose: true }) } } }, wait);
  }
  function start(e: React.PointerEvent, what: Drag["what"], i: number, mode: Drag["mode"], orig: Box) {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    select(what === "shape" ? { kind: "shape", i } : { kind: what });
    // the name / photo is drawn in the PDF picture: a copy of its pixels moves with the pointer (no waiting for the PDF)
    if ((what === "name" || what === "photo") && canvas.current) setGhost({ what, src: snapshot(orig), box: orig, from: orig });
    live.current = { what, i, mode, sx: e.clientX, sy: e.clientY, orig, dx: 0, dy: 0 };
    setDrag(live.current);
  }
  /** The lines a moving box can catch: page edges and centre, the margins, and the edges and centres of the other elements. */
  function guideTargets(d: Drag) {
    const { w: PW, h: PH } = PAGE_PT.a4;
    const pad = LAYOUT_PAD[shown!.layout];
    const xs = [0, PW / 2, PW, pad.l, PW - pad.r];
    const ys = [0, PH / 2, PH, pad.t, PH - pad.b];
    const add = (b: Box) => {
      xs.push(b.x, b.x + b.w / 2, b.x + b.w);
      ys.push(b.y, b.y + b.h / 2, b.y + b.h);
    };
    free.forEach((f, j) => !(d.what === "shape" && j === d.i) && add(f));
    if (d.what !== "qr" && qrNow) add(qrNow);
    for (const b of ["name", "photo"] as Block[]) if (d.what !== b && blockNow(b)) add(blockNow(b)!);
    return { xs, ys };
  }
  function move(e: React.PointerEvent) {
    if (!live.current) return;
    const d: Drag = { ...live.current, dx: e.clientX - live.current.sx, dy: e.clientY - live.current.sy, gx: undefined, gy: undefined, guides: undefined };
    if (d.mode === "move" && !e.altKey && shown) {
      const { w: PW, h: PH } = PAGE_PT.a4;
      const cx = Math.max(0, Math.min(PW - d.orig.w, d.orig.x + d.dx / k));
      const cy = Math.max(0, Math.min(PH - d.orig.h, d.orig.y + d.dy / k));
      const { xs, ys } = guideTargets(d);
      const thr = CATCH_PX / k;
      const best = (own: number[], targets: number[]) => {
        let r: { off: number; at: number } | null = null;
        for (const o of own) for (const t of targets) if (Math.abs(t - o) <= thr && (!r || Math.abs(t - o) < Math.abs(r.off))) r = { off: t - o, at: t };
        return r;
      };
      const bx = best([cx, cx + d.orig.w / 2, cx + d.orig.w], xs);
      const by = best([cy, cy + d.orig.h / 2, cy + d.orig.h], ys);
      // all lines that line up at the caught place are shown
      const lines = (own: number[], targets: number[], off: number) => [...new Set(targets.filter((t) => own.some((o) => Math.abs(o + off - t) < 0.5)).map((t) => Math.round(t * 100) / 100))];
      if (bx) d.gx = Math.round(cx + bx.off);
      if (by) d.gy = Math.round(cy + by.off);
      d.guides = {
        v: bx ? lines([cx, cx + d.orig.w / 2, cx + d.orig.w], xs, bx.off) : [],
        h: by ? lines([cy, cy + d.orig.h / 2, cy + d.orig.h], ys, by.off) : [],
      };
    }
    live.current = d;
    setDrag(d);
  }
  function end() {
    const d = live.current;
    live.current = null;
    setDrag(null);
    if (!d || !shown) return;
    if (Math.abs(d.dx) < 2 && Math.abs(d.dy) < 2) {
      setGhost(null);
      // a click on the name block also points the toolbar at the name
      if (d.what === "name") {
        setTextTarget("name");
        // the outline goes on the name's first line of text inside the block
        const o = d.orig;
        const first = geo?.texts.find((t) => t.s.trim() && t.x + t.w / 2 >= o.x - 2 && t.x + t.w / 2 <= o.x + o.w + 2 && t.y + t.h / 2 >= o.y - 2 && t.y + t.h / 2 <= o.y + o.h + 2);
        setHiAt(first ? { x: first.x + Math.min(4, first.w / 2), y: first.y + first.h / 2 } : null);
      }
      return; // a click selects only
    }
    if (d.what === "name" || d.what === "photo") {
      const from = blockNow(d.what);
      if (!from) return;
      const b = withDrag(from, d.what, 0, d);
      const at = { x: d.gx !== undefined ? Math.round(b.x) : snap(b.x), y: d.gy !== undefined ? Math.round(b.y) : snap(b.y) };
      placeBlock(d.what, at, from);
      return;
    }
    if (d.what === "qr" && qrNow) {
      const b = withDrag(qrNow, "qr", 0, d);
      commit({ ...shown, places: { ...shown.places, qr: { x: d.gx !== undefined ? Math.round(b.x) : snap(b.x), y: d.gy !== undefined ? Math.round(b.y) : snap(b.y) } } });
      return;
    }
    const f = free[d.i];
    if (!f) return;
    const b = withDrag(f, "shape", d.i, d);
    const px = d.mode === "move" && d.gx !== undefined ? Math.round(b.x) : snap(b.x);
    const py = d.mode === "move" && d.gy !== undefined ? Math.round(b.y) : snap(b.y);
    const next = free.map((x, j) => (j === d.i ? { ...x, x: px, y: py, w: snap(b.w) || 8, h: x.kind === "line" ? Math.max(1, Math.round(b.h)) : snap(b.h) || 8 } : x));
    commit({ ...shown, free: next });
  }

  const sel = selected?.kind === "shape" ? free[selected.i] : null;
  const capPct = sel ? Math.round(opacityCap(sel, sel.color, shown.layout, shown.accent, shown.text, sel.loose) * 100) : 100;
  const selInMargin = sel ? inMargin(sel, shown.layout) : true;
  // which kinds of text this shape covers (from the page's own text): the name, section headings, body text
  const covered = sel && geo ? geo.texts.filter((t) => overlaps(sel, t)) : [];
  const nameWords = fullName.toUpperCase().split(/\s+/).filter((w) => w.length > 1);
  const headTexts = Object.values(labels).filter(Boolean).map((x) => String(x).trim().toLowerCase());
  const kinds = new Set(covered.map((t) => (nameWords.some((w) => t.s.toUpperCase().includes(w)) ? "name" : headTexts.includes(t.s.trim().toLowerCase()) ? "headings" : "body")));
  const shapeBg = sel ? blend(sel.color, Math.min(sel.opacity, 1)) : "#ffffff";
  const kindColors = (k: string) => (k === "name" ? [shown.text.name?.color ?? TEXT_INK] : k === "headings" ? [shown.text.headings?.color ?? TEXT_INK] : [TEXT_INK, "#555555"]);
  // the contrast of the texts it really covers (all page text colours when nothing is known yet)
  const selContrast = !sel ? 21 : kinds.size ? Math.min(...[...kinds].flatMap(kindColors).map((c) => contrast(c, shapeBg))) : worstContrast(sel.color, Math.min(sel.opacity, 1), shown.accent, shown.text);
  const lightable = [...kinds].filter((k) => k === "name" || k === "headings") as ("name" | "headings")[];
  // light text meant for a shape, partly off that shape: a warning (never changed by itself)
  const offShape = (["name", "headings"] as const).filter((k) => {
    const on = shown?.text[k]?.on;
    if (!on || !geo) return false;
    const under = free.filter((f) => f.color === on);
    const mine = geo.texts.filter((t) => (k === "name" ? nameWords.some((w) => t.s.toUpperCase().includes(w)) : headTexts.includes(t.s.trim().toLowerCase())));
    const inShape = (t: Box) => under.some((f) => t.x >= f.x - 1 && t.y >= f.y - 1 && t.x + t.w <= f.x + f.w + 1 && t.y + t.h <= f.y + f.h + 1);
    return mine.some((t) => !inShape(t));
  });
  /** "Use light text": the covered name / headings get a light colour meant for this shape (TextStyle … on), one Undo step. */
  function useLightText() {
    if (!sel || !shown) return;
    const light = readableOn("#ffffff", shapeBg);
    const text = { ...shown.text };
    for (const k of lightable) text[k] = { ...(text[k] ?? {}), color: light, on: sel.color };
    commit({ ...shown, text });
  }
  const ratio = (n: number) => (lang === "en" ? n.toFixed(1) : n.toFixed(1).replace(".", ","));
  const setShape = (patch: Partial<FreeShapeT>, wait = 0) => {
    if (selected?.kind !== "shape") return;
    // light text meant for this shape keeps pointing at it when its colour changes
    const text = { ...shown.text };
    const old = free[selected.i]?.color;
    if (patch.color && old)
      for (const k of ["name", "headings"] as const) if (text[k]?.on === old) text[k] = { ...text[k], on: patch.color };
    commit({ ...shown, text, free: free.map((x, j) => (j === selected.i ? { ...x, ...patch } : x)) }, wait);
  };
  // geometry warnings: the QR over text (other than its own label)
  const qrOverText = !!qrNow && !!geo && geo.texts.some((t) => overlaps(qrNow, t) && !(t.x >= qrNow.x - 1 && t.x + t.w <= qrNow.x + qrNow.w + 1 && t.y >= qrNow.y - 2 && t.y + t.h <= qrNow.y + qrLabelH + 4));
  const shapesOverText = geo ? free.map((f, i) => (f.opacity > 0.35 && geo.texts.some((t) => overlaps(f, t)) ? i : -1)).filter((i) => i >= 0) : [];

  /** The pointer on the page, in points. */
  const pointOf = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  };
  /** The text item under a point (1 pt of slack). */
  const textAt = (p: { x: number; y: number }) => {
    const direct = geo?.texts.find((t) => t.s.trim() && p.x >= t.x - 1 && p.x <= t.x + t.w + 1 && p.y >= t.y - 1 && p.y <= t.y + t.h + 1);
    if (direct || !geo) return direct ?? null;
    // a heading's box is wider than its words (right-aligned headings, rules): a click anywhere in it counts
    const h = geo.sections.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    return h ? (geo.texts.find((t) => t.s.trim() && t.x + t.w / 2 >= h.x - 1 && t.x + t.w / 2 <= h.x + h.w + 1 && t.y + t.h / 2 >= h.y - 1 && t.y + t.h / 2 <= h.y + h.h + 1) ?? null) : null;
  };
  const ownNameWords = [...fullName.split(/\s+/), ...headline.split(/\s+/)].map((w) => w.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "")).filter((w) => w.length > 1);
  /** Name / job title, a section heading, or body text. */
  const kindOf = (t: Box & { s: string }): "name" | "headings" | "body" => {
    const ws = t.s.toUpperCase().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
    const nb = geo?.name;
    const inName = nb && t.x + t.w / 2 >= nb.x - 2 && t.x + t.w / 2 <= nb.x + nb.w + 2 && t.y + t.h / 2 >= nb.y - 2 && t.y + t.h / 2 <= nb.y + nb.h + 2;
    if (inName || (ws.length > 0 && ws.every((w) => ownNameWords.includes(w)) && t.y < 200)) return "name";
    const cx = t.x + t.w / 2;
    const cy = t.y + t.h / 2;
    if (geo?.sections.some((h) => cx >= h.x - 1 && cx <= h.x + h.w + 1 && cy >= h.y - 1 && cy <= h.y + h.h + 1) || headTexts.includes(t.s.trim().toLowerCase())) return "headings";
    return "body";
  };
  const hiText = hiAt ? textAt(hiAt) : null;

  return (
    <div className="stack gap-8" data-testid="page-editor">
     {/* the toolbar floats at the top of the preview column while the page scrolls under it */}
     <div ref={toolbar} className="pe-toolbar stack gap-8" data-testid="pe-toolbar">
      {lead}
      <div className="row gap-8 wrap" style={{ alignItems: "center" }}>
        <span className="small" style={{ fontWeight: 600 }}>
          {L("Add a shape", "Tambah bentuk")}:
        </span>
        {FREE_KINDS.map((kd) => (
          <button
            key={kd}
            type="button"
            className="chip"
            disabled={total >= MAX_ALL_SHAPES}
            onClick={() => {
              commit({ ...shown, free: [...free, newShape(kd, shown)] });
              // the reader checked it: tell the user if the shape did not make it in
              const app = useApp.getState();
              const back = app.aiStyle ? styleFromProgram(app.aiStyle.program, { layout: app.template, accent: app.accent }, { layout: app.template, own: true }) : null;
              if (!back || back.free.length <= free.length) {
                // say why (the reader's own reason) and leave a trace for a bug report
                const why = back ? (back.fixes.filter((f) => /shape|more than/.test(f)).at(-1) ?? "") : "the design program could not be read";
                console.warn(`[editor] adding a ${kd} was refused: ${why || "unknown reason"} (shapes ${total}/${MAX_ALL_SHAPES})`);
                return setAddFailed({ kind: kd, why });
              }
              setAddFailed(null);
              select({ kind: "shape", i: free.length });
            }}
            data-testid={`add-${kd}`}
            title={KIND_NAMES[kd][lang === "en" ? 0 : 1]}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <KindIcon kind={kd} />+ {KIND_NAMES[kd][lang === "en" ? 0 : 1]}
          </button>
        ))}
        <span className="small muted" data-testid="shape-count">
          {total}/{MAX_ALL_SHAPES}
        </span>
      </div>
      <div className="row gap-8 wrap" style={{ alignItems: "center", justifyContent: "space-between" }}>
        <HistoryButtons L={L} where="page" />
        <span className="row gap-4" style={{ alignItems: "center" }} role="group" aria-label={L("Zoom", "Zoom")} data-testid="zoom-controls">
          <button type="button" className="chip" onClick={() => setZoom({ mode: "pct", pct: [...ZOOM_STEPS].reverse().find((x) => x < Math.round(pct) - 0.5) ?? 50 })} disabled={Math.round(pct) <= 50} aria-label={L("Zoom out", "Perkecil")} data-testid="zoom-out">
            −
          </button>
          <span className="mono small" style={{ minWidth: 44, textAlign: "center" }} data-testid="zoom-pct">
            {Math.round(pct)}%
          </span>
          <button type="button" className="chip" onClick={() => setZoom({ mode: "pct", pct: ZOOM_STEPS.find((x) => x > Math.round(pct) + 0.5) ?? 200 })} disabled={Math.round(pct) >= 200} aria-label={L("Zoom in", "Perbesar")} data-testid="zoom-in">
            +
          </button>
          <button type="button" className={`chip ${zoom.mode === "fit" ? "on" : ""}`} onClick={() => setZoom({ mode: "fit", pct })} data-testid="zoom-fit">
            {L("Fit page", "Muat halaman")}
          </button>
          <button type="button" className={`chip ${zoom.mode === "width" ? "on" : ""}`} onClick={() => setZoom({ mode: "width", pct })} data-testid="zoom-width">
            {L("Full width", "Lebar penuh")}
          </button>
        </span>
      </div>

      {/* a fixed-height slot: selecting something must never shift the page under the pointer mid-drag */}
      <div style={{ height: 108 }} data-testid="shape-panel-slot">
        {sel && selected?.kind === "shape" ? (
          <div className="card-soft stack gap-4" style={{ padding: "8px 12px", height: "100%", boxSizing: "border-box", overflow: "hidden", justifyContent: "center" }} data-testid="shape-panel">
            <div className="row gap-12 wrap" style={{ alignItems: "center" }}>
              <strong className="small">
                {KIND_NAMES[sel.kind][lang === "en" ? 0 : 1]} {selected.i + 1}
              </strong>
              <label className="row gap-4 small" style={{ alignItems: "center" }}>
                {L("Colour", "Warna")}
                <input type="color" value={sel.color} onChange={(e) => setShape({ color: e.target.value }, 300)} data-testid="shape-color" />
              </label>
              <label className="row gap-4 small" style={{ alignItems: "center" }}>
                {L("Opacity", "Transparansi")}
                <span style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    step={5}
                    value={Math.min(Math.round(sel.opacity * 100), capPct)}
                    onChange={(e) => setShape({ opacity: Math.min(Number(e.target.value), capPct) / 100 }, 300)}
                    data-testid="shape-opacity"
                    data-cap={capPct}
                    style={{ width: 120 }}
                  />
                  {capPct < 100 && (
                    // the part above the limit is greyed out and cannot be reached
                    <span aria-hidden data-testid="opacity-blocked" style={{ position: "absolute", top: "50%", height: 8, marginTop: -4, left: `calc(8px + (100% - 16px) * ${(capPct - 5) / 95})`, right: 8, borderRadius: 4, background: "repeating-linear-gradient(45deg, #c9ccd2 0 3px, #e6e8ec 3px 6px)", pointerEvents: "none", opacity: 0.9 }} />
                  )}
                </span>
                <span className="mono">{Math.min(Math.round(sel.opacity * 100), capPct)}%</span>
              </label>
              <label className="row gap-4 small" style={{ alignItems: "center" }} title={L("Lets this shape be as solid as you like, even behind text.", "Membuat bentuk ini bebas pekat, juga di belakang teks.")}>
                <input type="checkbox" checked={!!sel.loose} onChange={(e) => setShape({ loose: e.target.checked || undefined })} data-testid="shape-free" />
                {L("Free design", "Desain bebas")}
              </label>
              <span className="mono small muted" data-testid="pos-readout" title={L("Arrow keys move 1 pt, Shift + arrow 10 pt", "Tombol panah menggeser 1 pt, Shift + panah 10 pt")}>
                x {Math.round(sel.x)} · y {Math.round(sel.y)} pt
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  commit({ ...shown, free: free.filter((_, j) => j !== selected.i) });
                  select(null);
                }}
                data-testid="shape-delete"
              >
                {L("Delete", "Hapus")}
              </button>
            </div>
            {sel.loose && !selInMargin && selContrast < 4.5 ? (
              <span className="small row gap-8 wrap" style={{ color: "#a4262c", alignItems: "center" }} data-testid="free-warning">
                {L(`Text on top of this shape may be hard to read (contrast ${ratio(selContrast)}:1; at least 4.5:1 is comfortable). It is allowed because Free design is on.`, `Teks di atas bentuk ini mungkin sulit dibaca (kontras ${ratio(selContrast)}:1; minimal 4,5:1 baru nyaman). Tetap diizinkan karena Desain bebas aktif.`)}
                {lightable.length > 0 && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={useLightText} data-testid="use-light-text" title={L("The name / headings on this shape get a light colour (one Undo step)", "Nama / judul di atas bentuk ini diberi warna terang (bisa di-Urungkan)")}>
                    {L("Use light text", "Pakai teks terang")}
                  </button>
                )}
                {kinds.has("body") && <span data-testid="body-covered">{L("Body text stays dark: move the shape off the body text.", "Teks isi tetap gelap: geser bentuk dari teks isi.")}</span>}
              </span>
            ) : sel.loose ? (
              <span className="small muted" data-testid="free-note">
                {L("Free design is on: no limit on opacity.", "Desain bebas aktif: transparansi tanpa batas.")}
              </span>
            ) : selInMargin ? (
              <span className="small muted" data-testid="opacity-cap-note">{L("In the margin: up to 100%.", "Di margin: sampai 100%.")}</span>
            ) : capPct >= 100 ? (
              <span className="small muted" data-testid="opacity-cap-note">{L("This colour is light enough: up to 100% even behind text.", "Warna ini cukup terang: boleh sampai 100% walau di belakang teks.")}</span>
            ) : (
              <span className="small" style={{ color: "#8a5a00" }} data-testid="opacity-cap-note">
                {L(`Max ${capPct}% for this colour: above that, the text on top falls under the 4.5:1 contrast needed to read it. Move it into the margin or turn on Free design.`, `Maks ${capPct}% untuk warna ini: di atasnya kontras teks di atas bentuk turun di bawah 4,5:1 sehingga sulit dibaca. Geser ke margin atau nyalakan Desain bebas.`)}
              </span>
            )}
          </div>
        ) : (selected?.kind === "name" || selected?.kind === "photo") && blockNow(selected.kind) ? (
          <div className="card-soft stack gap-4" style={{ padding: "8px 12px", height: "100%", boxSizing: "border-box", overflow: "hidden", justifyContent: "center" }} data-testid="block-panel">
            <div className="row gap-12 wrap" style={{ alignItems: "center" }}>
              <strong className="small">{selected.kind === "name" ? L("Name and job title", "Nama dan jabatan") : L("Photo", "Foto")}</strong>
              <span className="mono small muted" data-testid="pos-readout">
                x {Math.round(blockNow(selected.kind)!.x)} · y {Math.round(blockNow(selected.kind)!.y)} pt
              </span>
              <label className="row gap-4 small" style={{ alignItems: "center" }} title={L("Allows it to overlap text", "Mengizinkannya menumpuk teks")}>
                <input
                  type="checkbox"
                  checked={!!shown.places[selected.kind]?.loose}
                  onChange={(e) => {
                    const b = selected.kind as Block;
                    const cur = shown.places[b] ?? blockNow(b)!;
                    commit({ ...shown, places: { ...shown.places, [b]: { x: Math.round(cur.x), y: Math.round(cur.y), ...(e.target.checked && { loose: true }) } } });
                  }}
                  data-testid="place-free"
                />
                {L("Free design", "Desain bebas")}
              </label>
              {shown.places[selected.kind] && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    const places = { ...shown.places };
                    delete places[selected.kind as Block];
                    setRefused(null);
                    commit({ ...shown, places });
                  }}
                  data-testid="place-reset"
                >
                  {L("Back to the template's place", "Kembali ke posisi template")}
                </button>
              )}
            </div>
            <span className="small muted">
              {shown.places[selected.kind]?.loose
                ? L("Free design is on: it may cover text, so check that everything stays readable.", "Desain bebas aktif: boleh menumpuk teks, jadi pastikan semua tetap terbaca.")
                : L("Drag it or use the arrow keys (1 pt, Shift 10 pt). If it would cover text it goes back, unless Free design is on.", "Seret atau pakai tombol panah (1 pt, Shift 10 pt). Kalau menumpuk teks akan dikembalikan, kecuali Desain bebas dicentang.")}
            </span>
          </div>
        ) : selected?.kind === "qr" && qrNow ? (
          <div className="small muted" style={{ padding: "8px 12px" }} data-testid="qr-readout">
            QR · <span className="mono" data-testid="pos-readout">x {Math.round(qrNow.x)} · y {Math.round(qrNow.y)} pt</span> · {L("arrow keys move 1 pt, Shift + arrow 10 pt", "tombol panah menggeser 1 pt, Shift + panah 10 pt")}
          </div>
        ) : (
          <div className="small muted" style={{ padding: "8px 12px" }}>
            {L("Click a shape to change its colour or opacity, or to delete it. Drag shapes and the QR code; the grid is 4 pt; everything stays behind the text.", "Klik sebuah bentuk untuk mengubah warna atau transparansinya, atau menghapusnya. Geser bentuk dan QR; grid 4 pt; semua tetap di belakang teks.")}
          </div>
        )}
      </div>
     </div>

      <AdjustNotes L={L} />
      {offShape.length > 0 && (
        <div className="notice notice-warn small" data-testid="light-off-shape">
          {offShape.includes("name")
            ? L("Part of the light name is outside its dark shape and may be hard to read there. Move or enlarge the shape, or change the colour.", "Sebagian nama terang ada di luar bentuk gelapnya dan mungkin sulit dibaca di sana. Geser atau perbesar bentuknya, atau ganti warnanya.")
            : L("Some light headings are outside their dark shape and may be hard to read there.", "Sebagian judul terang ada di luar bentuk gelapnya dan mungkin sulit dibaca di sana.")}
        </div>
      )}
      {secNote && (
        <div className="small muted" role="status" data-testid="sec-note">
          {secNote} {L("Sections on page 2 move in the Section order list.", "Bagian di halaman 2 dipindah lewat daftar Urutan bagian.")}
        </div>
      )}
      {refused && (
        <div className="notice notice-warn small" data-testid="place-refused" data-over={refused.over}>
          {refused.what === "name"
            ? L("The name would cover text there, so it went back to its place. Tick Free design to keep it there anyway.", "Nama akan menumpuk teks di sana, jadi dikembalikan ke posisi semula. Centang Desain bebas untuk tetap menaruhnya di sana.")
            : L("The photo would cover text there, so it went back to its place. Tick Free design to keep it there anyway.", "Foto akan menumpuk teks di sana, jadi dikembalikan ke posisi semula. Centang Desain bebas untuk tetap menaruhnya di sana.")}
          {refused.over && <span className="mono"> (“{refused.over}”)</span>}
        </div>
      )}
      {PLACE_WHY[shown.layout] && (
        <div className="small muted" data-testid="place-why">
          {L("The name and photo cannot be moved in this design: ", "Nama dan foto tidak bisa dipindah di desain ini: ")}
          {PLACE_WHY[shown.layout]![lang === "en" ? 0 : 1]}
        </div>
      )}
      {addFailed && (
        <div className="notice notice-warn small" data-testid="add-failed">
          {L(`The ${KIND_NAMES[addFailed.kind][0].toLowerCase()} could not be added (the page rules did not accept it). Try another kind or Undo.`, `${KIND_NAMES[addFailed.kind][1]} tidak bisa ditambahkan (aturan halaman tidak menerimanya). Coba jenis lain atau Urungkan.`)}
          {addFailed.why && <span className="mono" style={{ display: "block", marginTop: 4, opacity: 0.8 }} data-testid="add-failed-why">{addFailed.why}</span>}
        </div>
      )}
      {qrOverText && (
        <div className="notice notice-warn small" data-testid="warn-qr-text">
          {L("The QR code now covers text. Move it to an empty spot (or Undo).", "QR sekarang menutupi teks. Geser ke tempat kosong (atau Urungkan).")}
        </div>
      )}
      {shapesOverText.length > 0 && (
        <div className="notice small" data-testid="warn-shape-text">
          {L(`Shape ${shapesOverText.map((i) => i + 1).join(", ")} is behind text; it is kept pale enough for the text to stay readable.`, `Bentuk ${shapesOverText.map((i) => i + 1).join(", ")} ada di belakang teks; dijaga cukup pucat agar teks tetap terbaca.`)}
        </div>
      )}
      {err && <div className="notice notice-warn small">{L("The page editor could not draw the page. The normal preview still works.", "Editor halaman tidak bisa menggambar halaman. Pratinjau biasa tetap berfungsi.")}</div>}

      <div
        ref={wrap}
        className="page-editor-stage"
        style={{ position: "relative", touchAction: "none", userSelect: "none", background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,.12)", width: stageW, flex: "none" }}
        data-zoom={Math.round(pct)}
        onPointerMove={(e) => {
          if (secDrag) return secMove(e);
          move(e);
          // a text cursor over the page's text (only when nothing is being dragged)
          if (!live.current) e.currentTarget.style.cursor = e.target === e.currentTarget || (e.target as HTMLElement).tagName === "CANVAS" ? (textAt(pointOf(e)) ? "text" : "") : "";
        }}
        onPointerUp={() => (secDrag ? secEnd() : end())}
        onPointerCancel={() => {
          live.current = null;
          setDrag(null);
        }}
        onPointerDown={(e) => {
          select(null);
          // text under the pointer: the toolbar formats that kind of text (handles stop the event before this)
          const at = pointOf(e);
          const hit = textAt(at);
          if (hit) {
            setTextTarget(kindOf(hit));
            setHiAt(at);
          } else setHiAt(null);
        }}
        data-scale={k}
      >
        {busy && busyLabel && (
          <span className="pdf-updating" role="status" data-testid="pdf-updating">
            {busyLabel}
          </span>
        )}
        {/* under the page picture: the free shapes (HTML, same geometry as the PDF) */}
        {geo && (
          <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }} data-testid="shape-layer">
            {free.map((f, i) => (
              <ShapeVisual key={i} f={f} b={withDrag(f, "shape", i)} k={k} i={i} />
            ))}
          </div>
        )}
        <canvas ref={canvas} data-testid="editor-canvas" style={{ display: "block", position: "relative", width: "100%" }} />
        {geo && (
          <>
            {drag?.guides && (
              <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none", zIndex: 4 }} data-testid="guides">
                {drag.guides.v.map((x) => (
                  <div key={`v${x}`} data-testid="guide-v" data-at={x} style={{ position: "absolute", left: x * k - 0.5, top: 0, bottom: 0, width: 1, background: "#e0248a" }} />
                ))}
                {drag.guides.h.map((y) => (
                  <div key={`h${y}`} data-testid="guide-h" data-at={y} style={{ position: "absolute", top: y * k - 0.5, left: 0, right: 0, height: 1, background: "#e0248a" }} />
                ))}
              </div>
            )}
            {qr && qrNow && (
              <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
                <QrVisual href={qr.href} label={qr.label} b={withDrag(qrNow, "qr", 0)} k={k} dark={shown.layout === "sidebar"} size={QR_SIZE[shown.layout] ?? 54} />
              </div>
            )}
            {hiText && (
              <div aria-hidden className="pe-text-hi" style={{ left: hiText.x * k - 2, top: hiText.y * k - 2, width: hiText.w * k + 4, height: hiText.h * k + 4 }} data-testid="text-hi" data-kind={kindOf(hiText)} data-text={hiText.s.trim().slice(0, 40)} />
            )}
            {geo.sections.filter((sec) => !locked.includes(sec.key as never)).map((sec) => (
              <button
                key={`sec-${sec.key}`}
                type="button"
                className={`pe-sec-grip ${secDrag?.key === sec.key ? "on" : ""}`}
                style={{ left: Math.max(0, sec.x * k - 22), top: sec.y * k + (sec.h * k) / 2 - 11 }}
                onPointerDown={(e) => secStart(e, sec.key)}
                aria-label={L(`Move the section ${labelOf(sec.key)} (drag up or down)`, `Pindahkan bagian ${labelOf(sec.key)} (seret ke atas atau bawah)`)}
                title={L("Drag to move this section", "Seret untuk memindah bagian ini")}
                data-testid={`sec-grip-${sec.key}`}
                data-box={`${sec.x},${sec.y},${sec.w},${sec.h}`}
              >
                ⠿
              </button>
            ))}
            {secDrag?.target && (() => {
              const t = geo.sections.find((x) => x.key === secDrag.target!.key)!;
              const y = secDrag.target.after ? t.y + t.h + 2 : t.y - 4;
              return <div aria-hidden className="pe-sec-line" style={{ left: t.x * k - 4, top: y * k, width: Math.max(80, t.w * k + 8) }} data-testid="sec-drop-line" />;
            })()}
            {(["name", "photo"] as Block[]).map((b) => {
              const at = blockNow(b);
              if (!at) return null;
              const box = withDrag(at, b, 0);
              return (
                <div
                  key={b}
                  className={`pe-handle ${selected?.kind === b ? "on" : ""}`}
                  style={{ left: box.x * k, top: box.y * k, width: box.w * k, height: box.h * k }}
                  onPointerDown={(e) => start(e, b, 0, "move", at)}
                  data-testid={`${b}-handle`}
                  data-box={`${at.x},${at.y},${at.w},${at.h}`}
                  title={b === "name" ? L("Name and job title: drag to move", "Nama dan jabatan: seret untuk memindah") : L("Photo: drag to move", "Foto: seret untuk memindah")}
                />
              );
            })}
            {free.map((f, i) => {
              const b = withDrag(f, "shape", i);
              const on = selected?.kind === "shape" && selected.i === i;
              return (
                <div
                  key={i}
                  className={`pe-handle ${on ? "on" : ""}`}
                  style={{ left: b.x * k, top: b.y * k, width: Math.max(6, b.w * k), height: Math.max(6, b.h * k), borderRadius: f.kind === "circle" ? "50%" : 2 }}
                  onPointerDown={(e) => start(e, "shape", i, "move", f)}
                  data-testid={`shape-${i}`}
                  data-box={`${f.x},${f.y},${f.w},${f.h}`}
                  title={KIND_NAMES[f.kind][lang === "en" ? 0 : 1]}
                >
                  {on && <span className="pe-size" onPointerDown={(e) => start(e, "shape", i, "size", f)} data-testid={`shape-${i}-size`} />}
                </div>
              );
            })}
            {qr && qrNow && (
              <div
                className={`pe-handle pe-qr ${selected?.kind === "qr" ? "on" : ""}`}
                style={{ left: withDrag(qrNow, "qr", 0).x * k, top: withDrag(qrNow, "qr", 0).y * k, width: qrNow.w * k, height: qrNow.h * k }}
                onPointerDown={(e) => start(e, "qr", 0, "move", qrNow)}
                data-testid="qr-handle"
                data-box={`${qrNow.x},${qrNow.y},${qrNow.w},${qrNow.h}`}
                title="QR"
              />
            )}
            {ghost && (
              <>
                {/* the place the name / photo left (white page) and its copied pixels at the new place */}
                <div aria-hidden style={{ position: "absolute", left: ghost.from.x * k, top: ghost.from.y * k, width: ghost.from.w * k, height: ghost.from.h * k, background: "#fff", pointerEvents: "none" }} data-testid={`ghost-mask-${ghost.what}`} />
                {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL copy of the page picture */}
                <img alt="" src={ghost.src} style={{ position: "absolute", left: withDrag(ghost.box, ghost.what, 0).x * k, top: withDrag(ghost.box, ghost.what, 0).y * k, width: ghost.box.w * k, height: ghost.box.h * k, pointerEvents: "none" }} data-testid={`ghost-${ghost.what}`} />
              </>
            )}

          </>
        )}
      </div>
      {style && <span hidden data-testid="editor-style-ok" />}
    </div>
  );
}
