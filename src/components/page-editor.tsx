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

import { FREE_KINDS, type FreeKind, freePrims, type FreeShapeT, LAYOUT_PAD, MAX_ALL_SHAPES, opacityCap, PAGE_PT, QR_SIZE, qrBox, SNAP, styleFromProgram } from "@/lib/ai-style";
import { commit, type Editable, useDesignUi, useEditable } from "@/lib/design-edit";
import { qrPath } from "@/lib/qr-path";
import { useApp } from "@/lib/store";

import { AdjustNotes, HistoryButtons } from "./design-editor";

type Box = { x: number; y: number; w: number; h: number };
type Geo = { scale: number; W: number; H: number; texts: (Box & { s: string })[]; qr: Box | null };
type Drag = { what: "shape" | "qr"; i: number; mode: "move" | "size"; sx: number; sy: number; orig: Box; dx: number; dy: number };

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

export function PageEditor({ blob, busy = false, busyLabel = "", qr = null }: { blob: Blob | null; busy?: boolean; busyLabel?: string; qr?: { href: string; label: string } | null }) {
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
  const [addFailed, setAddFailed] = useState<FreeKind | null>(null);

  // page 1 of the PDF on the canvas; text boxes and the QR's link box (in points) for the overlay
  useEffect(() => {
    if (!blob || !canvas.current || !wrap.current) return;
    let gone = false;
    const cv = canvas.current;
    const width = wrap.current.clientWidth;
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
        const links = (await page.getAnnotations()).filter((a: { subtype: string; rect: number[] }) => a.subtype === "Link" && Math.abs(a.rect[2] - a.rect[0] - (a.rect[3] - a.rect[1])) < 1 && a.rect[2] - a.rect[0] > 40) as { rect: number[] }[];
        const r = links[0]?.rect;
        if (gone) return;
        cv.width = off.width;
        cv.height = off.height;
        cv.style.width = `${width}px`;
        cv.style.height = `${vp1.height * scale}px`;
        cv.getContext("2d")!.drawImage(off, 0, 0);
        setGeo({ scale, W: vp1.width, H: vp1.height, texts, qr: r ? { x: r[0], y: vp1.height - r[3], w: r[2] - r[0], h: r[3] - r[1] } : null });
        setErr(false);
      } catch {
        if (!gone) setErr(true);
      }
    })();
    return () => {
      gone = true;
    };
  }, [blob]);

  if (!shown) return null;
  const free = shown.free ?? [];
  const total = shown.shapes.length + free.length;
  const k = geo?.scale ?? 1;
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
    if (d.mode === "move") return { ...b, x: clamp(d.orig.x + dx, 0, PW - b.w), y: clamp(d.orig.y + dy, 0, PH - b.h) };
    return { ...b, w: clamp(d.orig.w + dx, 8, PW - b.x), h: clamp(d.orig.h + dy, what === "shape" && free[i]?.kind === "line" ? 1 : 8, PH - b.y) };
  };
  const snap = (n: number) => Math.round(n / SNAP) * SNAP;

  function start(e: React.PointerEvent, what: Drag["what"], i: number, mode: Drag["mode"], orig: Box) {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    select(what === "qr" ? { kind: "qr" } : { kind: "shape", i });
    live.current = { what, i, mode, sx: e.clientX, sy: e.clientY, orig, dx: 0, dy: 0 };
    setDrag(live.current);
  }
  function move(e: React.PointerEvent) {
    if (!live.current) return;
    live.current = { ...live.current, dx: e.clientX - live.current.sx, dy: e.clientY - live.current.sy };
    setDrag(live.current);
  }
  function end() {
    const d = live.current;
    live.current = null;
    setDrag(null);
    if (!d || !shown) return;
    if (Math.abs(d.dx) < 2 && Math.abs(d.dy) < 2) return; // a click selects only
    if (d.what === "qr" && qrNow) {
      const b = withDrag(qrNow, "qr", 0, d);
      commit({ ...shown, places: { ...shown.places, qr: { x: snap(b.x), y: snap(b.y) } } });
      return;
    }
    const f = free[d.i];
    if (!f) return;
    const b = withDrag(f, "shape", d.i, d);
    const next = free.map((x, j) => (j === d.i ? { ...x, x: snap(b.x), y: snap(b.y), w: snap(b.w) || 8, h: x.kind === "line" ? Math.max(1, Math.round(b.h)) : snap(b.h) || 8 } : x));
    commit({ ...shown, free: next });
  }

  const sel = selected?.kind === "shape" ? free[selected.i] : null;
  const capPct = sel ? Math.round(opacityCap(sel, sel.color, shown.layout, shown.accent, shown.text) * 100) : 100;
  const setShape = (patch: Partial<FreeShapeT>, wait = 0) => selected?.kind === "shape" && commit({ ...shown, free: free.map((x, j) => (j === selected.i ? { ...x, ...patch } : x)) }, wait);
  // geometry warnings: the QR over text (other than its own label)
  const qrOverText = !!qrNow && !!geo && geo.texts.some((t) => overlaps(qrNow, t) && !(t.x >= qrNow.x - 1 && t.x + t.w <= qrNow.x + qrNow.w + 1 && t.y >= qrNow.y - 2 && t.y + t.h <= qrNow.y + qrLabelH + 4));
  const shapesOverText = geo ? free.map((f, i) => (f.opacity > 0.35 && geo.texts.some((t) => overlaps(f, t)) ? i : -1)).filter((i) => i >= 0) : [];

  return (
    <div className="stack gap-8" data-testid="page-editor">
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
              const back = app.aiStyle ? styleFromProgram(app.aiStyle.program, { layout: app.template, accent: app.accent }, { layout: app.template }) : null;
              if (!back || back.free.length <= free.length) return setAddFailed(kd);
              setAddFailed(null);
              select({ kind: "shape", i: free.length });
            }}
            data-testid={`add-${kd}`}
          >
            + {KIND_NAMES[kd][lang === "en" ? 0 : 1]}
          </button>
        ))}
        <span className="small muted" data-testid="shape-count">
          {total}/{MAX_ALL_SHAPES}
        </span>
      </div>
      <div className="row gap-8 wrap" style={{ alignItems: "center", justifyContent: "space-between" }}>
        <HistoryButtons L={L} where="page" />
        <span className="small muted">{L("Drag shapes and the QR code; the grid is 4 pt; everything stays behind the text.", "Geser bentuk dan QR; grid 4 pt; semua tetap di belakang teks.")}</span>
      </div>

      {/* a fixed-height slot: selecting something must never shift the page under the pointer mid-drag */}
      <div style={{ height: 76 }} data-testid="shape-panel-slot">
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
            {capPct < 100 ? (
              <span className="small" style={{ color: "#8a5a00" }} data-testid="opacity-cap-note">
                {L(`Max ${capPct}% because it is behind text. Move it into the margin for a solid colour.`, `Maks ${capPct}% karena di belakang teks. Geser ke margin untuk warna pekat.`)}
              </span>
            ) : (
              <span className="small muted">{L("In the margin: up to 100%.", "Di margin: sampai 100%.")}</span>
            )}
          </div>
        ) : (
          <div className="small muted" style={{ padding: "8px 12px" }}>
            {L("Click a shape to change its colour or opacity, or to delete it.", "Klik sebuah bentuk untuk mengubah warna atau transparansinya, atau menghapusnya.")}
          </div>
        )}
      </div>

      <AdjustNotes L={L} />
      {addFailed && (
        <div className="notice notice-warn small" data-testid="add-failed">
          {L(`The ${KIND_NAMES[addFailed][0].toLowerCase()} could not be added (the page rules did not accept it). Try another kind or Undo.`, `${KIND_NAMES[addFailed][1]} tidak bisa ditambahkan (aturan halaman tidak menerimanya). Coba jenis lain atau Urungkan.`)}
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
        style={{ position: "relative", touchAction: "none", userSelect: "none", background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,.12)" }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={() => {
          live.current = null;
          setDrag(null);
        }}
        onPointerDown={() => select(null)}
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
            {qr && qrNow && (
              <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
                <QrVisual href={qr.href} label={qr.label} b={withDrag(qrNow, "qr", 0)} k={k} dark={shown.layout === "sidebar"} size={QR_SIZE[shown.layout] ?? 54} />
              </div>
            )}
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
          </>
        )}
      </div>
      {style && <span hidden data-testid="editor-style-ok" />}
    </div>
  );
}
