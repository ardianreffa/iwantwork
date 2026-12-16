/**
 * Shared drawing for the link preview (Open Graph / X card) and the app icons, rendered by
 * next/og with the display font (Host Grotesk, OFL) from public/fonts/display.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const BLUE = "#298dff";
const BLUE_LIGHT = "#8cc4ff";

export async function displayFonts() {
  const dir = join(process.cwd(), "public/fonts/display");
  const [medium, bold] = await Promise.all([readFile(join(dir, "HostGrotesk_500Medium.ttf")), readFile(join(dir, "HostGrotesk_700Bold.ttf"))]);
  return [
    { name: "Host Grotesk", data: medium, weight: 500 as const, style: "normal" as const },
    { name: "Host Grotesk", data: bold, weight: 700 as const, style: "normal" as const },
  ];
}

/** 1200×630: the homepage hero (black, blue glow, "Your CV, then your job."). */
export function SharePicture() {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#050506", position: "relative", fontFamily: "Host Grotesk", color: "#fff" }}>
      {/* blue light, like the homepage glow */}
      <div style={{ position: "absolute", left: 60, top: -330, width: 1080, height: 620, backgroundImage: "radial-gradient(ellipse at center, rgba(41,141,255,0.75) 0%, rgba(41,141,255,0.25) 40%, rgba(41,141,255,0) 70%)" }} />
      <div style={{ position: "absolute", left: -260, top: 260, width: 720, height: 520, backgroundImage: "radial-gradient(ellipse at center, rgba(13,116,236,0.45) 0%, rgba(13,116,236,0) 70%)" }} />
      <div style={{ position: "absolute", left: 40, top: 40, display: "flex", fontSize: 34, fontWeight: 700, letterSpacing: -1.5 }}>
        <span style={{ letterSpacing: -1.5 }}>iwant</span>
        <span style={{ color: BLUE, letterSpacing: -1.5 }}>work</span>
      </div>
      <div style={{ display: "flex", fontSize: 20, color: "#c9cdd6", border: "1px solid rgba(255,255,255,0.22)", borderRadius: 8, padding: "6px 14px", letterSpacing: 0.4, marginBottom: 30 }}>
        ai partner for job seekers in Southeast Asia
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: 122, fontWeight: 500, lineHeight: 0.98, letterSpacing: -6 }}>
        <span style={{ letterSpacing: -6 }}>Your CV,</span>
        <span style={{ color: BLUE_LIGHT, letterSpacing: -6 }}>then your job.</span>
      </div>
      <div style={{ display: "flex", fontSize: 28, color: "#a5a8b0", marginTop: 36 }}>Every answer is a screen, not a chat.</div>
    </div>
  );
}

/** Square icon: "iw" in the logo colours on black. */
export function IconPicture({ size }: { size: number }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0a0a0b", borderRadius: size * 0.22, fontFamily: "Host Grotesk", fontWeight: 700, fontSize: size * 0.62, letterSpacing: -size * 0.04, color: "#fff", paddingBottom: size * 0.06 }}>
      <span style={{ letterSpacing: -size * 0.04 }}>i</span>
      <span style={{ color: BLUE }}>w</span>
    </div>
  );
}
