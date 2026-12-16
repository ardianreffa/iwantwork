/**
 * Auto-fit.
 * - A Customize choice (bigger text, airy spacing, another font) must never push a CV onto an
 *   extra page: if it would, the whole CV is shrunk a little, step by step. A short CV always
 *   ends up on one page.
 * - A last page with only a few lines left over is pulled back by shrinking at most to 90%.
 * - "Fit to 1 page" (custom.onePage) shrinks until the CV is one page, but body text never goes
 *   below 9 pt; when that is not enough the normal CV is kept and `onePageMissed` is set, so the
 *   app can say so honestly.
 * The caller shows a small note whenever `fit` < 1.
 */
import type { CvDocumentProps } from "./cv-document";
import { bodySizeOf, isShortCv } from "./cv-document";

export const FIT_STEPS = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.66];
/** The most a multi-page CV is shrunk to drop a nearly empty last page. */
const LEFTOVER_MIN = 0.9;
export const ONE_PAGE_MIN_PT = 9;

/** Number of pages in a PDF made by react-pdf (page objects are plain text in the file). */
export function countPages(bytes: Uint8Array) {
  const text = new TextDecoder("latin1").decode(bytes);
  return (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

export type Fitted = { bytes: Uint8Array; pages: number; fit: number; onePageMissed?: boolean };

export async function fitCv(props: CvDocumentProps, render: (p: CvDocumentProps) => Promise<Uint8Array>): Promise<Fitted> {
  const { onePage, ...style } = props.custom ?? {};
  let bytes = await render({ ...props, fit: 1 });
  let pages = countPages(bytes);
  if (pages === 1) return { bytes, pages, fit: 1 };

  if (onePage) {
    const floor = ONE_PAGE_MIN_PT / bodySizeOf(props);
    const steps = [...FIT_STEPS.filter((f) => f > floor), ...(floor < 1 ? [floor] : [])];
    for (const fit of steps) {
      const b = await render({ ...props, fit });
      if (countPages(b) === 1) return { bytes: b, pages: 1, fit };
    }
    return { bytes, pages, fit: 1, onePageMissed: true };
  }

  const custom = Object.keys(style).length ? style : null;
  // Target: one page for a short CV, otherwise no more pages than the template's default look.
  const target = isShortCv(props.cv) ? 1 : custom ? countPages(await render({ ...props, custom: undefined, fit: 1 })) : pages;
  let fit = 1;
  if (pages > target) {
    for (fit of FIT_STEPS) {
      bytes = await render({ ...props, fit });
      pages = countPages(bytes);
      if (pages <= target) break;
    }
  }
  // A last page holding only a few lines: try 90% first (one render when it does not help),
  // then the mildest step that still saves the page.
  if (pages > 1 && fit > LEFTOVER_MIN) {
    const tight = await render({ ...props, fit: LEFTOVER_MIN });
    if (countPages(tight) < pages) {
      for (const f of FIT_STEPS.filter((x) => x < fit && x > LEFTOVER_MIN)) {
        const b = await render({ ...props, fit: f });
        if (countPages(b) < pages) return { bytes: b, pages: countPages(b), fit: f };
      }
      return { bytes: tight, pages: countPages(tight), fit: LEFTOVER_MIN };
    }
  }
  return { bytes, pages, fit };
}
