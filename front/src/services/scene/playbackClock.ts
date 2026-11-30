import gsap from "gsap";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

let motionQuery: MediaQueryList | null = null;
const motionListeners = new Set<(reduced: boolean) => void>();

function query(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  motionQuery ??= window.matchMedia(REDUCED_MOTION_QUERY);
  return motionQuery;
}

/** True when the user asked the OS/browser to minimize animation. */
export function prefersReducedMotion(): boolean {
  return query()?.matches ?? false;
}

/** GSAP keeps its ticker (the lesson clock needs it) but stops animating on its own. */
function syncGsapWithMotionPreference(): void {
  if (prefersReducedMotion()) gsap.globalTimeline.pause();
  else gsap.globalTimeline.resume();
}

/** Subscribe to OS motion preference changes; returns an unsubscribe function. */
export function onReducedMotionChange(listener: (reduced: boolean) => void): () => void {
  const handleChange = (): void => listener(prefersReducedMotion());
  motionListeners.add(handleChange);
  const media = query();
  if (media) {
    if (typeof media.addEventListener === "function") media.addEventListener("change", handleChange);
    else media.addListener(handleChange);
  }
  return () => {
    motionListeners.delete(handleChange);
    if (media) {
      if (typeof media.removeEventListener === "function") media.removeEventListener("change", handleChange);
      else media.removeListener(handleChange);
    }
  };
}

onReducedMotionChange(syncGsapWithMotionPreference);
syncGsapWithMotionPreference();

/**
 * One clock for the whole lesson. GSAP timelines are seeked by this clock
 * instead of running on their own, so animations, camera moves and narration
 * cues stay in sync when the user changes speed or seeks.
 *
 * This is the only authority for time. Consumers (including AudioScheduler)
 * are slaves: they receive time/playing via sync() or onTick() and never keep
 * an independent running timer of their own.
 */
export class PlaybackClock {
  private time = 0;
  private length = 0;
  private speed = 1;
  private running = false;
  private loop = false;
  private readonly listeners = new Set<(timeMs: number) => void>();

  constructor() {
    gsap.ticker.add(this.tick);
  }

  setDuration(durationMs: number): void {
    this.length = Math.max(0, durationMs);
    if (this.time > this.length) this.seek(this.length);
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
  }

  setRate(rate: number): void {
    this.speed = Number.isFinite(rate) && rate > 0 ? rate : 1;
  }

  rate(): number {
    return this.speed;
  }

  play(): void {
    if (this.length <= 0) return;
    if (this.time >= this.length) this.time = 0;
    this.running = true;
    this.emit();
  }

  pause(): void {
    this.running = false;
  }

  seek(timeMs: number): void {
    this.time = Math.min(this.length, Math.max(0, Number.isFinite(timeMs) ? timeMs : 0));
    this.emit();
  }

  timeMs(): number {
    return this.time;
  }

  durationMs(): number {
    return this.length;
  }

  isPlaying(): boolean {
    return this.running;
  }

  onTick(listener: (timeMs: number) => void): () => void {
    this.listeners.add(listener);
    listener(this.time);
    return () => {
      this.listeners.delete(listener);
    };
  }

  destroy(): void {
    gsap.ticker.remove(this.tick);
    this.listeners.clear();
  }

  private emit(): void {
    for (const listener of this.listeners) listener(this.time);
  }

  private readonly tick = (_time: number, deltaMs: number): void => {
    if (!this.running || this.length <= 0) return;
    this.time += deltaMs * this.speed;
    if (this.time >= this.length) {
      if (this.loop) {
        this.time %= this.length;
      } else {
        this.time = this.length;
        this.running = false;
      }
    }
    this.emit();
  };
}
