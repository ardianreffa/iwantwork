/**
 * Campus and community organisations (a student association treasurer, a committee head) are
 * "Organisational Experience", never "Work Experience": the AI sometimes writes them as a job,
 * and they must not become job-search keywords either.
 */
import type { DraftData } from "./store";
import type { CvLang } from "./cv-lang";

export const ACT_ROLE =
  /\b(ketua|kepala|wakil|koordinator|sekretaris|bendahara|anggota|head|chair(?:man|person)?|president|vice|coordinator|secretary|treasurer|member|leader)\b/i;
export const ACT_ORG =
  /\b(himpunan|organisasi|bem|ukm|senat|komunitas|kepanitiaan|panitia|association|club|society|union|committee|student|mahasiswa|volunteer|relawan)\b/i;

/** A role in an organisation: an organisation role word AND an organisation name. */
export function isOrgRole(role: string, organization: string): boolean {
  return ACT_ROLE.test(role) && (ACT_ORG.test(organization) || ACT_ORG.test(role));
}

export const ORG_TITLE: Record<CvLang, string> = { en: "Organisational Experience", id: "Pengalaman Organisasi" };

/** Work experience only (no organisation roles): what job keywords and job types come from. */
export const workRoles = (experiences: { role: string; organization: string }[]) => experiences.filter((e) => !isOrgRole(e.role, e.organization));

const ORG_LIST = /^(kegiatan|organisasi|aktivitas|activities|organi[sz]ations?|leadership|pengalaman organisasi|organi[sz]ational experience)$/i;
export const isOrgTitle = (title: string) => ORG_LIST.test(title.trim());

/** Organisation roles the AI wrote as jobs move to the Organisational Experience list. */
export function orgToExtras(d: DraftData, lang: CvLang): DraftData {
  const orgs = d.experiences.filter((e) => isOrgRole(e.role, e.organization));
  if (!orgs.length) return d;
  const items = orgs.map((e) => {
    const who = [e.role, e.organization].filter((x) => x.trim()).join(", ");
    const when = e.period.trim() && !/^\[.*\]$/.test(e.period.trim()) ? ` (${e.period.trim()})` : "";
    const what = e.bullets.map((b) => b.trim().replace(/\.$/, "")).filter(Boolean).join("; ");
    return `${who}${when}${what ? `: ${what}` : ""}`;
  });
  const extras = d.extras.map((x) => ({ ...x }));
  const i = extras.findIndex((x) => isOrgTitle(x.title));
  if (i >= 0) extras[i].items = [...extras[i].items, ...items];
  else extras.push({ title: ORG_TITLE[lang], items });
  return { ...d, experiences: d.experiences.filter((e) => !orgs.includes(e)), extras };
}
