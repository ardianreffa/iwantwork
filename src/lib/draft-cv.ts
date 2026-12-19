import { classifyExtra, type Cv, emptyCv, newId, type Profile } from "./cv";
import { restore } from "./pii";
import type { DraftData } from "./store";

/** Turns the reviewed draft into the structured CV: only used sentences and ticked skills. */
export function buildCvFromDraft(
  data: DraftData,
  used: Record<string, boolean>,
  skills: Record<string, boolean>,
  profile: Profile,
): Cv {
  const r = (s: string) => restore(s, profile);
  const cv = emptyCv();
  cv.headline = used.headline ? r(data.headline) : "";
  cv.summary = data.summary
    .filter((_, i) => used[`sum.${i}`])
    .map(r)
    .join(" ");
  cv.experiences = data.experiences.map((e, i) => ({
    id: newId(),
    role: r(e.role),
    organization: r(e.organization),
    period: r(e.period),
    location: r(e.location),
    bullets: e.bullets.filter((_, j) => used[`exp.${i}.b.${j}`]).map(r),
  }));
  cv.education = data.education.map((e, i) => ({
    id: newId(),
    degree: r(e.degree),
    school: r(e.school),
    period: r(e.period),
    details: e.details.filter((_, j) => used[`edu.${i}.d.${j}`]).map(r),
  }));
  cv.skills = data.skills.filter((s) => skills[s]).map(r);
  if (data.skillCats) cv.skillCats = Object.fromEntries(data.skills.filter((s) => skills[s] && data.skillCats![s]).map((s) => [r(s), data.skillCats![s]]));
  cv.extras = data.extras
    .map((x, i) => ({
      id: newId(),
      title: r(x.title),
      kind: classifyExtra(x.title),
      items: x.items.filter((_, k) => used[`ext.${i}.${k}`]).map(r),
    }))
    .filter((x) => x.items.length);
  return cv;
}
