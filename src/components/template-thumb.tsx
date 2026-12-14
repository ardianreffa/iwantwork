import type { TemplateId } from "@/lib/store";

/** Tiny HTML sketch of each CV template, for the picker (no images, no PDF render). */
export function TemplateThumb({ id, accent = "#111111" }: { id: TemplateId; accent?: string }) {
  const line = (w: number, key: number, color = "#e3e5e9", h = 3) => (
    <div key={key} style={{ height: h, width: `${w}%`, background: color, borderRadius: 2, marginTop: 3 }} />
  );
  const body = (n = 7) => [80, 92, 70, 86, 60, 90, 74, 82].slice(0, n).map((w, i) => line(w, i));
  const head = (color: string, i = 0) => line(40, 100 + i, color, 3.5);
  const round = (size: number, bg: string, border?: string) => (
    <div style={{ width: size, height: size, borderRadius: 99, background: bg, border, flex: "none" }} />
  );

  let inner: React.ReactNode;
  switch (id) {
    case "creative":
      inner = (
        <div style={{ display: "flex", height: "100%" }}>
          <div style={{ width: "34%", background: accent, padding: 5 }}>
            {line(80, 1, "rgba(255,255,255,.8)", 4)}
            {line(60, 2, "rgba(255,255,255,.4)")}
            {line(70, 3, "rgba(255,255,255,.4)")}
          </div>
          <div style={{ flex: 1, padding: 6 }}>
            {head(accent)}
            {body(6)}
          </div>
        </div>
      );
      break;
    case "header":
      inner = (
        <>
          <div style={{ background: accent, padding: 6, display: "flex", gap: 4, alignItems: "center" }}>
            {round(13, "rgba(255,255,255,.35)", "1.5px solid #fff")}
            <div style={{ flex: 1 }}>{line(70, 1, "#fff", 4)}</div>
          </div>
          <div style={{ padding: 6 }}>
            {head(accent)}
            {body(5)}
          </div>
        </>
      );
      break;
    case "timeline":
      inner = (
        <div style={{ padding: 7 }}>
          {line(60, 1, "#222", 5)}
          {line(40, 2, accent)}
          <div style={{ display: "flex", marginTop: 6 }}>
            <div style={{ width: 2, background: accent, opacity: 0.4, marginLeft: 8, marginRight: 6 }} />
            <div style={{ flex: 1 }}>{body(7)}</div>
          </div>
        </div>
      );
      break;
    case "elegant":
      inner = (
        <div style={{ padding: "9px 10px", display: "flex", flexDirection: "column", alignItems: "center" }}>
          {line(50, 1, "#333", 4)}
          {line(14, 2, accent, 1.5)}
          <div style={{ width: "100%", marginTop: 6 }}>
            {line(26, 3, accent, 2)}
            {body(3)}
            <div style={{ height: 5 }} />
            {line(26, 4, accent, 2)}
            {body(3)}
          </div>
        </div>
      );
      break;
    case "cards":
      inner = (
        <div style={{ background: `color-mix(in srgb, ${accent} 10%, white)`, padding: 4, height: "100%" }}>
          <div style={{ background: "#fff", borderRadius: 3, padding: 4 }}>{line(50, 1, "#222", 4)}</div>
          <div style={{ display: "flex", gap: 3, marginTop: 3 }}>
            <div style={{ flex: 1.6, background: "#fff", borderRadius: 3, padding: 4 }}>
              {head(accent)}
              {body(5)}
            </div>
            <div style={{ flex: 1, background: "#fff", borderRadius: 3, padding: 4 }}>
              {head(accent, 1)}
              {body(4)}
            </div>
          </div>
        </div>
      );
      break;
    case "bold":
      inner = (
        <>
          <div style={{ height: 4, background: accent }} />
          <div style={{ padding: 6 }}>
            {line(78, 1, "#111", 7)}
            {line(45, 2, accent, 3)}
            <div style={{ height: 4 }} />
            {line(50, 3, "#111", 4.5)}
            {body(4)}
          </div>
        </>
      );
      break;
    default: {
      const center = id === "classic";
      inner = (
        <div style={{ padding: 7, display: "flex", flexDirection: "column", alignItems: center ? "center" : "flex-start" }}>
          {line(55, 1, "#222", id === "compact" ? 3.5 : 5)}
          {line(35, 2, id === "modern" ? "#298dff" : "#999")}
          <div style={{ width: "100%", marginTop: 5 }}>
            {head("#333")}
            {body(id === "compact" ? 8 : 6)}
          </div>
        </div>
      );
    }
  }
  return (
    <div className="tpl-thumb" aria-hidden>
      {inner}
    </div>
  );
}
