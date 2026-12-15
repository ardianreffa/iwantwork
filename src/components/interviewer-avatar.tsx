/**
 * Illustrated faces for the two FICTIONAL interviewers, drawn here as SVG (not photos of real
 * people). The mouth moves while the interviewer is speaking.
 */
import { INTERVIEWERS, type InterviewerId } from "@/lib/interview-store";

const LOOK: Record<InterviewerId, { skin: string; hair: string; shirt: string; bg: string }> = {
  male: { skin: "#c98f62", hair: "#1d1a19", shirt: "#298dff", bg: "#dcebff" },
  female: { skin: "#d9a27a", hair: "#2b1d16", shirt: "#0a0a0b", bg: "#f3e6dc" },
};

export function InterviewerAvatar({ id, size = 120, speaking = false }: { id: InterviewerId; size?: number; speaking?: boolean }) {
  // sessions saved before the rename may still say raka/laras
  const key: InterviewerId = id === "male" || (id as string) === "raka" ? "male" : "female";
  const c = LOOK[key];
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={`${INTERVIEWERS[key].name} (illustration)`} className={speaking ? "avatar-speaking" : ""} data-avatar={key}>
      <circle cx="60" cy="60" r="60" fill={c.bg} />
      {key === "female" && <path d="M28 62c0-26 14-40 32-40s32 14 32 40v34H28z" fill={c.hair} />}
      {/* shoulders */}
      <path d="M18 120c2-22 20-32 42-32s40 10 42 32z" fill={c.shirt} />
      {key === "male" && <path d="M52 88l8 10 8-10z" fill="#fff" />}
      {/* neck + head */}
      <rect x="52" y="72" width="16" height="16" rx="6" fill={c.skin} />
      <ellipse cx="60" cy="56" rx="22" ry="25" fill={c.skin} />
      {key === "male" ? (
        <path d="M37 52c-1-16 9-25 23-25s25 8 23 25c-4-9-12-12-23-12s-19 3-23 12z" fill={c.hair} />
      ) : (
        <path d="M37 54c2-17 11-25 23-25s21 8 23 25c-7-4-14-12-17-18-6 9-17 15-29 18z" fill={c.hair} />
      )}
      {/* eyes and brows */}
      <circle cx="51" cy="58" r="2.4" fill="#1d1a19" />
      <circle cx="69" cy="58" r="2.4" fill="#1d1a19" />
      <path d="M46 51q5-3 10 0M64 51q5-3 10 0" stroke="#1d1a19" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {/* mouth: a smile, or an open mouth that moves while speaking */}
      {speaking ? (
        <ellipse className="avatar-mouth" cx="60" cy="69" rx="5" ry="3" fill="#7a2e2e" />
      ) : (
        <path d="M53 67q7 6 14 0" stroke="#7a2e2e" strokeWidth="2" fill="none" strokeLinecap="round" />
      )}
      {key === "female" && <circle cx="38" cy="62" r="2" fill="#298dff" />}
      {key === "female" && <circle cx="82" cy="62" r="2" fill="#298dff" />}
    </svg>
  );
}
