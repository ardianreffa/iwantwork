"use client";

import { pdf } from "@react-pdf/renderer";
import { useEffect, useRef, useState } from "react";

import { CvDocument, type CvDocumentProps } from "./cv-document";
import { fitCv } from "./fit";
import { registerCvFonts } from "./fonts";

const renderBytes = async (p: CvDocumentProps) => new Uint8Array(await (await pdf(<CvDocument {...p} />).toBlob()).arrayBuffer());

/** Builds the PDF in the browser (auto-fitted, see fit.ts). Nothing is uploaded. */
export type FitInfo = { fit: number; pages: number; onePageMissed: boolean };

export async function makeCvPdfFitted(props: CvDocumentProps): Promise<{ blob: Blob } & FitInfo> {
  registerCvFonts(`${window.location.origin}/fonts`);
  const { bytes, fit, pages, onePageMissed } = await fitCv(props, renderBytes);
  return { blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), fit, pages, onePageMissed: !!onePageMissed };
}

export async function makeCvPdf(props: CvDocumentProps): Promise<Blob> {
  return (await makeCvPdfFitted(props)).blob;
}

/** Live preview: re-renders the real PDF shortly after any change. `onFit` reports auto-shrinking. */
export default function PdfPreview({ doc, loadingLabel, onFit, onBlob, onBusy, updatingLabel, hidden = false }: { doc: CvDocumentProps; loadingLabel: string; onFit?: (info: FitInfo) => void; onBlob?: (blob: Blob) => void; onBusy?: (busy: boolean) => void; updatingLabel?: string; hidden?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const key = JSON.stringify(doc);
  // the key the PDF on screen was made from: when it differs, a new PDF is being made
  const [madeFor, setMadeFor] = useState<string | null>(null);
  const busy = madeFor !== key;
  const busyRef = useRef(onBusy);
  useEffect(() => {
    busyRef.current?.(busy);
  }, [busy]);
  const fitRef = useRef(onFit);
  const blobRef = useRef(onBlob);
  useEffect(() => {
    fitRef.current = onFit;
    blobRef.current = onBlob;
    busyRef.current = onBusy;
  });

  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    const timer = setTimeout(async () => {
      const { blob, ...info } = await makeCvPdfFitted(JSON.parse(key));
      if (cancelled) return;
      fitRef.current?.(info);
      blobRef.current?.(blob);
      made = URL.createObjectURL(blob);
      setUrl(made);
      setMadeFor(key);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (made) setTimeout(() => URL.revokeObjectURL(made!), 1000);
    };
  }, [key]);

  if (!url) {
    return (
      <div className="pdf-frame row" style={{ justifyContent: "center" }}>
        <span className="muted">{loadingLabel}</span>
      </div>
    );
  }
  return (
    <div style={{ position: "relative" }} data-busy={busy ? "1" : "0"} data-testid="pdf-preview-box">
      {!hidden && <iframe title="CV PDF" className="pdf-frame" src={`${url}#toolbar=0&navpanes=0&view=FitH`} data-testid="pdf-preview" />}
      {hidden && <iframe title="CV PDF" src={`${url}#toolbar=0`} data-testid="pdf-preview" style={{ display: "none" }} />}
      {busy && updatingLabel && !hidden && (
        <span className="pdf-updating" role="status" data-testid="pdf-updating">
          {updatingLabel}
        </span>
      )}
    </div>
  );
}
