/**
 * [Placeholders] in a CV or a CV draft, addressed by path ("experiences.0.bullets.1#0" = the
 * first placeholder in that bullet). Used by the AI's "missing info" form: the AI only chooses
 * labels and questions; filling is done here, by code, with the user's own values.
 */
import { PLACEHOLDER_RE } from "@/lib/cv";

export type Slot = { id: string; placeholder: string; text: string };

/** Personal-data tokens are not blanks to fill. */
const TOKENS = /^\[(NAMA|HP|EMAIL|ALAMAT|NAME|PHONE|ADDRESS)\]$/i;
const SKIP = new Set(["id", "missing", "order"]);

export function slotsOf(value: unknown, path = ""): Slot[] {
  if (typeof value === "string") {
    return [...value.matchAll(PLACEHOLDER_RE)].filter((m) => !TOKENS.test(m[0])).map((m, n) => ({ id: `${path}#${n}`, placeholder: m[0], text: value }));
  }
  if (Array.isArray(value)) return value.flatMap((v, i) => slotsOf(v, path ? `${path}.${i}` : String(i)));
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .filter(([k]) => !SKIP.has(k))
      .flatMap(([k, v]) => slotsOf(v, path ? `${path}.${k}` : k));
  }
  return [];
}

/** Replaces the n-th fillable placeholder of a text. */
function fillNth(text: string, n: number, value: string) {
  let k = -1;
  return text.replace(PLACEHOLDER_RE, (m) => (TOKENS.test(m) ? m : ++k === n ? value : m));
}

/** A copy with the given slots filled. Empty values keep the placeholder. Returns how many were filled. */
export function fillSlots<T>(obj: T, values: Record<string, string>): { result: T; filled: number } {
  const result = structuredClone(obj);
  const known = new Set(slotsOf(obj).map((s) => s.id));
  const entries = Object.entries(values)
    .map(([id, v]) => [id, v.replace(/[[\]]/g, "").trim().slice(0, 120)] as const)
    .filter(([id, v]) => v && known.has(id))
    // last placeholder first, so earlier ones in the same text keep their numbers
    .sort(([a], [b]) => Number(b.split("#")[1]) - Number(a.split("#")[1]));
  for (const [id, v] of entries) {
    const [path, n] = id.split("#");
    const keys = path.split(".");
    let parent: Record<string, unknown> = result as Record<string, unknown>;
    for (const k of keys.slice(0, -1)) parent = parent[k] as Record<string, unknown>;
    const last = keys[keys.length - 1];
    if (typeof parent[last] === "string") parent[last] = fillNth(parent[last] as string, Number(n), v);
  }
  return { result, filled: entries.length };
}
