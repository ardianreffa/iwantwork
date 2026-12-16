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
export default function PdfPreview({ doc, loadingLabel, onFit }: { doc: CvDocumentProps; loadingLabel: string; onFit?: (info: FitInfo) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const key = JSON.stringify(doc);
  const fitRef = useRef(onFit);
  useEffect(() => {
    fitRef.current = onFit;
  });

  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    const timer = setTimeout(async () => {
      const { blob, ...info } = await makeCvPdfFitted(JSON.parse(key));
      if (cancelled) return;
      fitRef.current?.(info);
      made = URL.createObjectURL(blob);
      setUrl(made);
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
  return <iframe title="CV PDF" className="pdf-frame" src={`${url}#toolbar=0&navpanes=0&view=FitH`} data-testid="pdf-preview" />;
}
