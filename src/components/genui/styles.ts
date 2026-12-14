import type { CSSProperties } from "react";

// Shared inline styles for the custom generative-UI components.
// Inline styles keep the components self-contained (no CSS file import),
// so `openui generate` can load them on the server without a bundler.

export const card: CSSProperties = {
  border: "1px solid #e8e9ec",
  borderRadius: 16,
  padding: 20,
  background: "#ffffff",
  color: "#0a0a0b",
  fontFamily: "inherit",
  boxShadow: "0 1px 2px rgba(10,10,11,.04), 0 8px 24px rgba(10,10,11,.04)",
  width: "100%",
  boxSizing: "border-box",
};

export const titleText: CSSProperties = { fontSize: 18, fontWeight: 500, letterSpacing: "-0.025em", marginBottom: 2 };

export const muted: CSSProperties = { fontSize: 13, color: "#5d6068" };

export const chip: CSSProperties = {
  border: "1px solid #a9d0ff",
  background: "#eaf3ff",
  color: "#0b4f9c",
  borderRadius: 99,
  padding: "4px 10px",
  fontSize: 12,
  fontWeight: 500,
  cursor: "pointer",
};
