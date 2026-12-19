/**
 * Which template the one-click CV recommends. The AI proposes one; for a creative role (designer,
 * UI/UX, illustrator, content) with a portfolio link, code makes it a creative template and says
 * in the reason that an ATS template is the alternative for job portals.
 */
import { isAts } from "./cv-style";
import { type Links } from "./links";
import type { TemplateId } from "./store";

const CREATIVE =
  /\b(design|designer|desain|desainer|ui|ux|graphic|grafis|illustrator|ilustrator|illustration|visual|motion|animator|creative|kreatif|art director|content creator|konten kreator|pembuat konten|content|konten|copywriter|videographer|photographer|fotografer|video editor)\b/i;

/** Creative role by its headline and job titles (not by skills: many jobs list Canva or Figma). */
export const isCreativeRole = (text: string) => CREATIVE.test(text);

export const hasPortfolioLink = (links: Links | undefined) => [links?.portfolio, links?.behance, links?.dribbble].some((x) => (x ?? "").trim());

export const ATS_ALTERNATIVE: TemplateId = "modern";

export function pickTemplate(opts: {
  ai: TemplateId | null;
  roleText: string;
  links: Links | undefined;
  name: (id: TemplateId) => string;
  L: (en: string, id: string) => string;
}): { id: TemplateId | null; reason: string | null } {
  const { ai, roleText, links, name, L } = opts;
  if (!isCreativeRole(roleText) || !hasPortfolioLink(links)) return { id: ai, reason: null };
  const id: TemplateId = ai && !isAts(ai) ? ai : "accentgrid";
  const ats = name(ATS_ALTERNATIVE);
  return {
    id,
    reason: L(
      `A creative role with a portfolio link: ${name(id)} shows your work and a QR code to it. For job portals that read CVs with ATS, ${ats} is the plain alternative.`,
      `Peran kreatif dengan tautan portofolio: ${name(id)} menonjolkan karyamu dan memberi QR code ke portofolio. Untuk portal lowongan yang membaca CV dengan ATS, ${ats} adalah pilihan polosnya.`,
    ),
  };
}
