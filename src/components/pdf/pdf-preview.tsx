"use client";

import { pdf } from "@react-pdf/renderer";
import { useEffect, useState } from "react";

import { CvDocument, type CvDocumentProps } from "./cv-document";
import { registerCvFonts } from "./fonts";

/** Builds the PDF in the browser. Nothing is uploaded. */
export async function makeCvPdf(props: CvDocumentProps): Promise<Blob> {
  registerCvFonts(`${window.location.origin}/fonts`);
  return pdf(<CvDocument {...props} />).toBlob();
}

/** Live preview: re-renders the real PDF shortly after any change. */
export default function PdfPreview({ doc, loadingLabel }: { doc: CvDocumentProps; loadingLabel: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const key = JSON.stringify(doc);

  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    const timer = setTimeout(async () => {
      const blob = await makeCvPdf(JSON.parse(key));
      if (cancelled) return;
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
