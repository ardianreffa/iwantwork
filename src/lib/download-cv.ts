"use client";

/**
 * The header's "Download PDF" on every page except the design page: builds the PDF from the saved
 * CV, template and style (the same props the design page uses) and saves it. Loaded only when the
 * button is pressed, so the PDF code is not part of the other pages.
 * Returns "none" (no CV), "noname" (the design page explains what is missing) or "ok".
 */
import { useApp } from "./store";
import { docPropsFromState } from "./use-doc-props";

let running = false;

export async function downloadSavedCv(): Promise<"none" | "noname" | "ok"> {
  const doc = docPropsFromState(useApp.getState());
  if (!doc) return "none";
  if (!doc.profile.fullName.trim()) return "noname";
  if (running) return "ok";
  running = true;
  try {
    const { makeCvPdf } = await import("@/components/pdf/pdf-preview");
    const blob = await makeCvPdf(doc);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `CV-${doc.profile.fullName.trim().replace(/[^\p{L}\p{N}]+/gu, "-") || "iwantwork"}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return "ok";
  } finally {
    running = false;
  }
}
