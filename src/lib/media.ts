/**
 * Camera, microphone and speech recognition in one place, so they can all be switched off
 * together: when the interview ends (button or time up), when the user leaves the page, and
 * when the tab is closed. Every stream and recognizer the app opens goes through here.
 */

type Stoppable = { stop: () => void; abort?: () => void };

const streams = new Set<MediaStream>();
const recognizers = new Set<Stoppable>();
// Bumped by stopAllMedia: a camera that was still being opened at that moment is closed on arrival.
let epoch = 0;

/** getUserMedia, remembered so stopAllMedia can close it. Null when the user said no. */
export async function openMedia(constraints: MediaStreamConstraints): Promise<MediaStream | null> {
  const at = epoch;
  let s: MediaStream;
  try {
    s = await navigator.mediaDevices.getUserMedia(constraints);
  } catch {
    return null;
  }
  if (at !== epoch) {
    s.getTracks().forEach((t) => t.stop());
    return null;
  }
  streams.add(s);
  return s;
}

/** Stop every track of one stream (camera light off) and forget it. */
export function closeMedia(s: MediaStream | null | undefined) {
  if (!s) return;
  s.getTracks().forEach((t) => t.stop());
  streams.delete(s);
}

export function trackRecognizer(r: Stoppable) {
  recognizers.add(r);
}
export function untrackRecognizer(r: Stoppable) {
  recognizers.delete(r);
}

/** Abort a speech recognizer at once (stop() would keep the microphone open to finish the last words). */
export function abortRecognizer(r: Stoppable | null | undefined) {
  if (!r) return;
  try {
    if (r.abort) r.abort();
    else r.stop();
  } catch {
    // already stopped
  }
  recognizers.delete(r);
}

/** Camera, microphone and speech recognition: all off. */
export function stopAllMedia() {
  epoch++;
  [...streams].forEach(closeMedia);
  [...recognizers].forEach(abortRecognizer);
}

/** Close everything when the tab is closed or the page is left. Returns the remover. */
export function stopMediaOnPageExit() {
  const off = () => stopAllMedia();
  window.addEventListener("pagehide", off);
  window.addEventListener("beforeunload", off);
  return () => {
    window.removeEventListener("pagehide", off);
    window.removeEventListener("beforeunload", off);
    off();
  };
}
