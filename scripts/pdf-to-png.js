/* eslint-disable -- JXA (osascript) script, not Node/browser code */
// macOS only (JXA + PDFKit): renders every page of a PDF to PNG.
// osascript -l JavaScript scripts/pdf-to-png.js <in.pdf> <out-prefix> <width>  →  <out-prefix>-1.png, -2.png …
ObjC.import("PDFKit");
ObjC.import("AppKit");
function run(argv) {
  const [input, prefix, w] = argv;
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(input));
  const width = Number(w) || 600;
  const n = doc.pageCount;
  for (let i = 0; i < n; i++) {
    const page = doc.pageAtIndex(i);
    const box = page.boundsForBox($.kPDFDisplayBoxMediaBox);
    const height = Math.round((width * box.size.height) / box.size.width);
    const img = page.thumbnailOfSizeForBox($.NSMakeSize(width, height), $.kPDFDisplayBoxMediaBox);
    const rep = $.NSBitmapImageRep.imageRepWithData(img.TIFFRepresentation);
    const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
    png.writeToFileAtomically(`${prefix}-${i + 1}.png`, true);
  }
  return String(n);
}
