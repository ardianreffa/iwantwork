import qrcode from "qrcode-generator";

/** A QR code as one SVG path (a unit square per dark module) for the page editor's HTML copy of it. Same encoder and level as the PDF. */
export function qrPath(url: string): { n: number; d: string } {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.isDark(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && qr.isDark(r, c)) c++;
      d += `M${start} ${r}h${c - start}v1h-${c - start}z`;
    }
  }
  return { n, d };
}
