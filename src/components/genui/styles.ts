import type { CSSProperties } from "react";

// Shared inline styles for the custom generative-UI components.
// Inline styles keep the components self-contained (no CSS file import),
// so `openui generate` can load them on the server without a bundler.

export const card: CSSProperties = {
  border: "1px solid #e3e6eb",
  borderRadius: 14,
  padding: 18,
  background: "#ffffff",
  color: "#1c2330",
  fontFamily: "inherit",
  boxShadow: "0 1px 3px rgba(16,24,40,.06)",
  width: "100%",
  boxSizing: "border-box",
};

export const titleText: CSSProperties = { fontSize: 17, fontWeight: 700, marginBottom: 2 };

export const muted: CSSProperties = { fontSize: 13, color: "#667085" };

export const chip: CSSProperties = {
  border: "1px solid #c7d2fe",
  background: "#eef2ff",
  color: "#3730a3",
  borderRadius: 99,
  padding: "4px 10px",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
};
