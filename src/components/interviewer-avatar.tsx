/**
 * Illustrated faces for the four FICTIONAL interviewers, drawn here as simple SVG shapes (not
 * photos or likenesses of real people). The mouth moves while the interviewer is speaking.
 */
import { INTERVIEWERS, type InterviewerId } from "@/lib/interview-store";

type Look = { skin: string; hair: string; shirt: string; bg: string };

const LOOK: Record<InterviewerId, Look> = {
  // Mike: short side-parted brown hair, glasses, navy shirt
  "en-male": { skin: "#e8b895", hair: "#6b4a2f", shirt: "#1f3a5f", bg: "#dcebff" },
  // Eryn: auburn bob with a side fringe, teal top, small gold earrings
  "en-female": { skin: "#f1c7a5", hair: "#b8732f", shirt: "#1f7a6d", bg: "#e1f3ee" },
  // Agus: short black hair with a quiff, moustache, patterned maroon shirt
  "id-male": { skin: "#b87a4b", hair: "#141010", shirt: "#7a2e1f", bg: "#fdebd3" },
  // Arunika: long black hair with a middle part, black blazer, pearl earrings
  "id-female": { skin: "#c98f62", hair: "#1d1a19", shirt: "#0a0a0b", bg: "#f3e6dc" },
};

const INK = "#1d1a19";

export function InterviewerAvatar({ id, name, size = 120, speaking = false }: { id: InterviewerId; name?: string; size?: number; speaking?: boolean }) {
  const key: InterviewerId = id in LOOK ? id : "en-female";
  const c = LOOK[key];
  const label = `${name ?? INTERVIEWERS[key].name} (illustration)`;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={label} className={speaking ? "avatar-speaking" : ""} data-avatar={key}>
      <circle cx="60" cy="60" r="60" fill={c.bg} />

      {/* hair behind the head */}
      {key === "en-female" && <path d="M33 58c0-22 12-34 27-34s27 12 27 34v24c-6 3-12 4-18 4H51c-6 0-12-1-18-4z" fill={c.hair} />}
      {key === "id-female" && <path d="M30 60c0-25 13-38 30-38s30 13 30 38v50H30z" fill={c.hair} />}

      {/* shoulders */}
      <path d="M18 120c2-22 20-32 42-32s40 10 42 32z" fill={c.shirt} />
      {key === "en-male" && <path d="M50 88l10 12 10-12-4-2-6 7-6-7z" fill="#fff" />}
      {key === "id-male" && (
        <g fill="#e0b45a">
          <circle cx="36" cy="108" r="2" />
          <circle cx="48" cy="100" r="2" />
          <circle cx="72" cy="100" r="2" />
          <circle cx="84" cy="108" r="2" />
          <circle cx="60" cy="112" r="2" />
          <path d="M55 89l5 7 5-7z" />
        </g>
      )}
      {key === "id-female" && <path d="M52 89l8 14 8-14z" fill="#fff" />}
      {key === "en-female" && <path d="M48 90q12 9 24 0" stroke="#fff" strokeWidth="2" fill="none" />}

      {/* neck + head */}
      <rect x="52" y="72" width="16" height="16" rx="6" fill={c.skin} />
      <ellipse cx="60" cy="56" rx="22" ry="25" fill={c.skin} />

      {/* hair on top */}
      {key === "en-male" && <path d="M37 52c-2-17 9-26 24-26 13 0 24 8 22 24-5-8-11-11-17-11l-4 6-3-6c-8 0-16 4-22 13z" fill={c.hair} />}
      {key === "id-male" && <path d="M38 50c-1-15 8-24 22-24 9 0 15 3 18 6 3-1 6 1 6 4-1 4 0 10-1 14-4-8-10-11-23-11-10 0-17 3-22 11z" fill={c.hair} />}
      {key === "en-female" && <path d="M37 54c3-18 12-26 25-26 12 0 21 9 21 22-10-2-21-8-27-17-4 9-11 16-19 21z" fill={c.hair} />}
      {key === "id-female" && <path d="M37 54c1-17 10-26 23-26s22 9 23 26c-8-5-15-12-23-20-8 8-15 15-23 20z" fill={c.hair} />}

      {/* eyes and brows */}
      <circle cx="51" cy="58" r="2.4" fill={INK} />
      <circle cx="69" cy="58" r="2.4" fill={INK} />
      <path d="M46 51q5-3 10 0M64 51q5-3 10 0" stroke={INK} strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {key === "en-male" && (
        <g stroke={INK} strokeWidth="1.6" fill="none">
          <rect x="44" y="53" width="13" height="10" rx="4" />
          <rect x="63" y="53" width="13" height="10" rx="4" />
          <path d="M57 57h6" />
        </g>
      )}
      {key === "id-male" && <path d="M52 64q8-3 16 0q-8 3-16 0z" fill={c.hair} />}

      {/* mouth: a smile, or an open mouth that moves while speaking */}
      {speaking ? (
        <ellipse className="avatar-mouth" cx="60" cy="69" rx="5" ry="3" fill="#7a2e2e" />
      ) : (
        <path d="M53 68q7 6 14 0" stroke="#7a2e2e" strokeWidth="2" fill="none" strokeLinecap="round" />
      )}

      {/* earrings */}
      {key === "en-female" && (
        <g fill="#e0b45a">
          <circle cx="38" cy="63" r="2" />
          <circle cx="82" cy="63" r="2" />
        </g>
      )}
      {key === "id-female" && (
        <g fill="#fff" stroke="#d9d3c7" strokeWidth="0.6">
          <circle cx="38" cy="63" r="2.4" />
          <circle cx="82" cy="63" r="2.4" />
        </g>
      )}
    </svg>
  );
}
