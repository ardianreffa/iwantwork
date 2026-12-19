/** Runs fn after `wait` ms; a newer call with the same key replaces the waiting one (wait 0: now). */
const timers = new Map<string, ReturnType<typeof setTimeout>>();
export function later(key: string, fn: () => void, wait = 0) {
  const t = timers.get(key);
  if (t) clearTimeout(t);
  timers.delete(key);
  if (!wait) return fn();
  timers.set(key, setTimeout(() => (timers.delete(key), fn()), wait));
}
/** Drops a waiting call. */
export const cancelLater = (key: string) => {
  const t = timers.get(key);
  if (t) clearTimeout(t);
  timers.delete(key);
};
