/**
 * Auto-fit: a Customize choice (bigger text, airy spacing, another font) must never push a CV
 * onto an extra page. If it would, the whole CV is shrunk a little, step by step, and the
 * caller shows a small note. A short CV always ends up on one page.
 */
import type { CvDocumentProps } from "./cv-document";
import { isShortCv } from "./cv-document";

export const FIT_STEPS = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.66];

/** Number of pages in a PDF made by react-pdf (page objects are plain text in the file). */
export function countPages(bytes: Uint8Array) {
  const text = new TextDecoder("latin1").decode(bytes);
  return (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

export type Fitted = { bytes: Uint8Array; pages: number; fit: number };

export async function fitCv(props: CvDocumentProps, render: (p: CvDocumentProps) => Promise<Uint8Array>): Promise<Fitted> {
  const first = { ...props, fit: 1 };
  let bytes = await render(first);
  let pages = countPages(bytes);
  if (pages === 1) return { bytes, pages, fit: 1 };
  const custom = props.custom && Object.keys(props.custom).length ? props.custom : null;
  // Target: one page for a short CV, otherwise no more pages than the template's default look.
  const target = isShortCv(props.cv) ? 1 : custom ? countPages(await render({ ...props, custom: undefined, fit: 1 })) : pages;
  if (pages <= target) return { bytes, pages, fit: 1 };
  let fit = 1;
  for (fit of FIT_STEPS) {
    bytes = await render({ ...props, fit });
    pages = countPages(bytes);
    if (pages <= target) break;
  }
  return { bytes, pages, fit };
}
