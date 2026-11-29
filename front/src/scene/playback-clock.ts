import gsap from "gsap";

/**
 * One clock for the whole lesson. GSAP timelines are seeked by this clock
 * instead of running on their own, so animations, camera moves and narration
 * cues stay in sync when the user changes speed or seeks.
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
