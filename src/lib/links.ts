/**
 * Profile links (LinkedIn, GitHub, portfolio…). Personal data: they live in the profile in this
 * browser, are hidden from the AI (see pii.ts) and are only printed in the CV's contact line.
 */
export const LINK_KINDS = ["linkedin", "github", "portfolio", "behance", "dribbble", "other"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export type Links = Partial<Record<LinkKind, string>>;

export const LINK_LABELS: Record<LinkKind, [string, string]> = {
  linkedin: ["LinkedIn", "LinkedIn"],
  github: ["GitHub", "GitHub"],
  portfolio: ["Portfolio / website", "Portofolio / situs web"],
  behance: ["Behance", "Behance"],
  dribbble: ["Dribbble", "Dribbble"],
  other: ["Other link", "Tautan lain"],
};

export const LINK_PLACEHOLDERS: Record<LinkKind, string> = {
  linkedin: "linkedin.com/in/your-name",
  github: "github.com/your-name",
  portfolio: "your-name.com",
  behance: "behance.net/your-name",
  dribbble: "dribbble.com/your-name",
  other: "https://…",
};

const TECH = /\b(developer|engineer|engineering|programmer|software|data|analyst|analis|scientist|devops|back[- ]?end|front[- ]?end|full[- ]?stack|machine learning|web|mobile|android|ios|qa|tester|it support|cloud|sql|python|javascript|typescript)\b/i;
const DESIGN = /\b(design|designer|desain|desainer|ui|ux|graphic|grafis|illustrator|ilustrator|visual|motion|creative|kreatif|art director|figma)\b/i;
const PORTFOLIO = /\b(writer|penulis|copywriter|content|konten|photographer|fotografer|videographer|editor|journalist|jurnalis|marketing|social media|architect|arsitek)\b/i;

/**
 * Which links fit the job in the CV (a rule in code, so it is the same every time):
 * tech/data → LinkedIn + GitHub; design → LinkedIn + portfolio + Behance + Dribbble;
 * writing/content/marketing → LinkedIn + portfolio; anything else → LinkedIn.
 */
export function suggestLinks(roleText: string): LinkKind[] {
  const out: LinkKind[] = ["linkedin"];
  if (DESIGN.test(roleText)) out.push("portfolio", "behance", "dribbble");
  if (TECH.test(roleText)) out.push("github");
  if (PORTFOLIO.test(roleText) && !out.includes("portfolio")) out.push("portfolio");
  return out;
}

/** "https://www.linkedin.com/in/rina/" → "linkedin.com/in/rina" (what the CV shows). */
export function shortUrl(url: string) {
  return url
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "");
}

/** A clickable address: adds https:// when the user left it out. */
export function hrefOf(url: string) {
  const u = url.trim();
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

/** The filled links in a fixed order. */
export function filledLinks(links: Links | undefined): { kind: LinkKind; url: string }[] {
  return LINK_KINDS.map((kind) => ({ kind, url: (links?.[kind] ?? "").trim() })).filter((l) => l.url);
}
