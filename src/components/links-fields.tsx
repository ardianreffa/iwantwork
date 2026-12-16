"use client";

import { useState } from "react";

import type { Profile } from "@/lib/cv";
import { LINK_KINDS, LINK_LABELS, LINK_PLACEHOLDERS, type LinkKind } from "@/lib/links";
import { useApp } from "@/lib/store";

/**
 * "Links" in the profile: LinkedIn, GitHub, portfolio… All optional. The kinds that fit the
 * user's job are shown as suggested fields (never filled in for them); the rest can be added.
 */
export function LinksFields({ suggested, profile, setProfile }: { suggested: LinkKind[]; profile: Profile; setProfile: (p: Partial<Profile>) => void }) {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const links = profile.links ?? {};
  const [added, setAdded] = useState<LinkKind[]>([]);
  const shown = LINK_KINDS.filter((k) => suggested.includes(k) || (links[k] ?? "").trim() || added.includes(k));
  const rest = LINK_KINDS.filter((k) => !shown.includes(k));
  const set = (k: LinkKind, v: string) => setProfile({ links: { ...links, [k]: v } });
  return (
    <div className="stack gap-12" data-testid="links-fields">
      <div>
        <h3 className="h3" style={{ fontSize: 15 }}>
          {L("Links", "Tautan")} <span className="opt">({L("optional", "opsional")})</span>
        </h3>
        <p className="small muted">{L("Shown in your CV's contact line. Never sent to the AI.", "Tampil di baris kontak CV-mu. Tidak pernah dikirim ke AI.")}</p>
      </div>
      <div className="entry-fields" style={{ gap: 12 }}>
        {shown.map((k) => (
          <div className="field" key={k} data-link={k}>
            <label htmlFor={`link-${k}`}>
              {LINK_LABELS[k][lang === "en" ? 0 : 1]}{" "}
              {suggested.includes(k) && !(links[k] ?? "").trim() && (
                <span className="link-suggested" data-testid={`link-suggested-${k}`}>
                  {L("suggested for your role", "disarankan untuk peranmu")}
                </span>
              )}
            </label>
            <input id={`link-${k}`} className="input" type="url" inputMode="url" value={links[k] ?? ""} placeholder={LINK_PLACEHOLDERS[k]} onChange={(e) => set(k, e.target.value)} />
          </div>
        ))}
      </div>
      {rest.length > 0 && (
        <div className="row gap-8 wrap">
          {rest.map((k) => (
            <button key={k} type="button" className="chip-btn" onClick={() => setAdded((a) => [...a, k])} data-add-link={k}>
              + {LINK_LABELS[k][lang === "en" ? 0 : 1]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
