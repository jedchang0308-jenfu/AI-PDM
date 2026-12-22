// Drop reads from the previous foreground interval before requesting fresh proof.
export function watchPdmReturn(suspend: () => void, refresh: () => void) {
  let queued = false;
  let active = true;
  const pause = () => {
    queued = false;
    suspend();
  };
  const resume = () => {
    if (document.hidden || queued) return;
    queued = true;
    suspend();
    queueMicrotask(() => {
      if (!active || !queued) return;
      queued = false;
      if (!document.hidden) refresh();
    });
  };
  const visibility = () => document.hidden ? pause() : resume();
  const restored = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
  window.addEventListener("offline", pause);
  window.addEventListener("online", resume);
  window.addEventListener("pagehide", pause);
  window.addEventListener("pageshow", restored);
  document.addEventListener("visibilitychange", visibility);
  return () => {
    active = false;
    window.removeEventListener("offline", pause);
    window.removeEventListener("online", resume);
    window.removeEventListener("pagehide", pause);
    window.removeEventListener("pageshow", restored);
    document.removeEventListener("visibilitychange", visibility);
  };
}
