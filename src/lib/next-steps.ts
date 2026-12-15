/** Pages that only work once there is a CV. */
const NEEDS_CV_PAGES = ["/edit", "/design", "/interview"];
/** Words in a step that ask for something done with the user's CV (EN/ID). */
const NEEDS_CV_TEXT = /\b(blanks?|isian|tailor|sesuaikan|my cv|cv[- ]?(ku|mu|saya)|cv-?ku|cv-?mu|my resume|template|desain cv|design my|interview|wawancara|apply|applications?|lamar|lamaran|melamar|match(es)?|cocok|saved jobs|lowongan tersimpan)\b/i;

/**
 * Next steps that fit what the user has: with no CV yet, steps that need one (fill the blanks,
 * tailor, design, practise an interview, apply) are dropped, and a "write my CV" step is added.
 * Code check on top of the prompt rule, so the AI cannot suggest the impossible.
 */
export function stepsForUser(steps: Record<string, unknown>[], hasCv: boolean, L: (en: string, id: string) => string) {
  if (hasCv) return steps;
  const ok = steps.filter((s) => {
    const href = String(s.href ?? "");
    if (href === "/story") return true;
    if (NEEDS_CV_PAGES.includes(href)) return false;
    return !NEEDS_CV_TEXT.test(`${s.label ?? ""} ${s.prompt ?? ""}`);
  });
  if (!ok.some((s) => s.href === "/story"))
    ok.unshift({ label: L("Write my CV from my story", "Tulis CV-ku dari ceritaku"), href: "/story", description: L("Everything else starts from a CV.", "Semua fitur lain dimulai dari CV.") });
  return ok;
}
