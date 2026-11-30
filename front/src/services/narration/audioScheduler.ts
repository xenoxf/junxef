import {
  estimateNarrationMs,
  type AudioEvent,
  type NarrationSegment,
  type NarrationStatus,
  type WordTiming,
  type World,
} from "@junxef/shared";
import { NarrationSocket } from "../narrationSocketService";
import { log, logDev, logError } from "../logService";
import { isPiperWebEnabled, synthesizeWithPiperWeb } from "./piperWeb";

const FALLBACK_DELAY_MS = 900;
/** Safety net when the provider starts a stream but never sends `audio.end`. */
const TTS_WATCHDOG_MS = 8000;
const DRIFT_CHECK_MS = 1200;
const DRIFT_TOLERANCE_MS = 90;
/** A playhead delta above this is a seek/repeat, not a normal clock tick. */
const SEEK_JUMP_MS = 250;

export type AudioFormat = "mp3" | "pcm_s16le" | "opus";

export function timingsFromBoundaries(
  text: string,
  boundaries: Array<{ charIndex: number; atMs: number }>,
): WordTiming[] {
  const words = [...text.matchAll(/\S+/g)].map((match) => ({
    word: match[0],
    start: match.index ?? 0,
  }));
  let cursor = 0;
  return words.map((entry, index) => {
    const start =
      boundaries.find((boundary) => boundary.charIndex >= entry.start && boundary.charIndex < entry.start + entry.word.length)?.atMs ??
      boundaries[index]?.atMs ??
      cursor;
    const end = Math.max(
      start,
      boundaries[index + 1]?.atMs ?? start + Math.max(120, entry.word.length * 70),
    );
    cursor = end;
    return { word: entry.word, startMs: Math.round(start), endMs: Math.round(end) };
  });
}

/**
 * @param onEnd / onError are registered *before* speak(): some browsers fire
 * `onend` synchronously for empty utterances and an handler attached afterwards
 * would be lost.
 */
export function speakWithBrowser(
  text: string,
  rate = 1,
  language = "es-ES",
  onBoundary?: (charIndex: number) => void,
  onEnd?: () => void,
  onError?: (event: SpeechSynthesisErrorEvent) => void,
): SpeechSynthesisUtterance | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    log("voz", "Web Speech no disponible");
    return null;
  }
  log("voz", `hablando con Web Speech (${text.length} caracteres, ${rate}×, ${language})`);
  window.speechSynthesis.cancel();
  // No truncation: word timings are computed over the whole segment, so the
  // spoken text and its karaoke intervals must describe the same string.
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language;
  utterance.rate = rate;
  const voices = window.speechSynthesis.getVoices();
  const match =
    voices.find((voice) => voice.lang.toLowerCase() === language.toLowerCase()) ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith(language.slice(0, 2).toLowerCase()));
  if (match) utterance.voice = match;
  if (onBoundary) {
    utterance.onboundary = (event) => onBoundary(event.charIndex);
  }
  if (onEnd) utterance.onend = onEnd;
  if (onError) utterance.onerror = onError;
  window.speechSynthesis.speak(utterance);
  return utterance;
}

export function audioMimeType(format: AudioFormat): string {
  if (format === "mp3") return "audio/mpeg";
  if (format === "opus") return "audio/ogg; codecs=opus";
  return "audio/wav";
}

/** Piper streams raw s16le samples; browsers need a RIFF/WAVE wrapper. */
export function wrapPcmInWav(pcm: Uint8Array, sampleRate: number, channels: number): Uint8Array {
  const rate = Number.isFinite(sampleRate) && sampleRate > 0 ? Math.round(sampleRate) : 22050;
  const count = Number.isFinite(channels) && channels > 0 ? Math.round(channels) : 1;
  const header = new Uint8Array(44);
  const view = new DataView(header.buffer);
  const ascii = (offset: number, value: string): void => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, count, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * count * 2, true);
  view.setUint16(32, count * 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  const wav = new Uint8Array(44 + pcm.byteLength);
  wav.set(header, 0);
  wav.set(pcm, 44);
  return wav;
}

interface BufferedChunk {
  index: number;
  data: string;
}

interface SegmentState {
  id: string;
  text: string;
  t: number;
  durationMs: number;
  language: string;
  rate: number;
  chunks: BufferedChunk[];
  streaming: boolean;
  finished: boolean;
  failed: boolean;
  url: string | null;
  voice: "audio" | "speech" | null;
  utterance: SpeechSynthesisUtterance | null;
  format: AudioFormat;
  sampleRate: number;
  channels: number;
  wordTimings: WordTiming[] | null;
  /** Clock time at which the current voice began (karaoke anchor). */
  voiceStartMs: number | null;
  /** Offset into the segment when that voice began. */
  voiceOffsetMs: number;
}

const createState = (segment: Pick<NarrationSegment, "id" | "text" | "t"> & {
  durationMs?: number;
  language?: string;
  rate?: number;
  status?: NarrationStatus;
  wordTimings?: WordTiming[];
}): SegmentState => ({
  id: segment.id,
  text: segment.text,
  t: segment.t,
  durationMs:
    segment.durationMs && segment.durationMs > 0
      ? segment.durationMs
      : estimateNarrationMs(segment.text, segment.rate ?? 1),
  language: segment.language ?? "es-ES",
  rate: segment.rate ?? 1,
  chunks: [],
  streaming: false,
  // An already-synthesized segment from a saved world has no streamed chunks:
  // go straight to the local voice instead of waiting for a fallback timer.
  finished: segment.status === "done",
  failed: segment.status === "failed",
  url: null,
  voice: null,
  utterance: null,
  format: "mp3",
  sampleRate: 22050,
  channels: 1,
  wordTimings: segment.wordTimings?.length ? segment.wordTimings : null,
  voiceStartMs: null,
  voiceOffsetMs: 0,
});

/**
 * Narration playback on the lesson clock.
 *
 * The stage clock is the only authority for time: every `sync`/`onTick` call
 * hands this scheduler the current playhead and play state. There is no local
 * clock here -- only playback-rate drift correction on the *voice*, which
 * never writes back into the lesson clock.
 *
 * The backend can synthesize a segment long before it is due, so audio is
 * buffered per segment and started when the playhead reaches `segment.t`.
 * Web Speech (or local Piper WASM) is the fallback when no audio chunks exist.
 */
export class AudioScheduler {
  private readonly socket = new NarrationSocket();
  private readonly segments = new Map<string, SegmentState>();
  private disconnectFn: (() => void) | null = null;
  private currentId: string | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private readonly blobUrls = new Set<string>();
  private fallbackTimer: number | null = null;
  private watchdogTimer: number | null = null;
  private driftTimer: number | null = null;
  private timeMs = 0;
  private playing = false;
  private rateValue = 1;
  private lastCaption: string | null = null;
  /** A seek performed while paused: restart (not resume) the voice on play. */
  private staleVoice = false;

  constructor(
    private readonly onCaption: (text: string | null) => void,
    private readonly rate: () => number,
    private readonly onWords?: (timings: WordTiming[], text: string, startMs: number) => void,
    private readonly onError?: (error: Error) => void,
  ) {
    this.rateValue = this.rate();
  }

  connect(token: string): () => void {
    log("audio", "conectando scheduler");
    this.disconnectFn = this.socket.connect(token, (event) => this.handle(event), this.onError);
    return this.disconnectFn;
  }

  disconnect(): void {
    log("audio", "desconectando scheduler");
    this.stopCurrent();
    for (const url of this.blobUrls) URL.revokeObjectURL(url);
    this.blobUrls.clear();
    this.disconnectFn?.();
    this.disconnectFn = null;
    this.socket.disconnect();
  }

  /** Merge the authoritative narration list without dropping buffered audio. */
  setWorld(world: World): void {
    const seen = new Set<string>();
    for (const segment of world.narration) {
      seen.add(segment.id);
      const existing = this.segments.get(segment.id);
      if (existing) {
        existing.text = segment.text;
        existing.t = segment.t;
        existing.language = segment.language ?? existing.language;
        existing.rate = segment.rate ?? existing.rate;
        if (segment.durationMs && segment.durationMs > 0) existing.durationMs = segment.durationMs;
        if (segment.wordTimings?.length) existing.wordTimings = segment.wordTimings;
        if (segment.status === "done" && existing.chunks.length === 0) existing.finished = true;
        if (segment.status === "failed") existing.failed = true;
      } else {
        this.segments.set(segment.id, createState(segment));
      }
    }
    for (const id of [...this.segments.keys()]) {
      if (!seen.has(id)) this.segments.delete(id);
    }
    this.rateValue = this.rate();
    this.sync(this.timeMs, this.playing);
  }

  remember(segment: NarrationSegment): void {
    logDev("audio", `guardando segmento ${segment.id}`, segment.text);
    const existing = this.segments.get(segment.id);
    if (!existing) {
      this.segments.set(segment.id, createState(segment));
      return;
    }
    existing.text = segment.text;
    existing.t = segment.t;
    existing.durationMs = segment.durationMs ?? existing.durationMs;
    existing.language = segment.language ?? existing.language;
    if (segment.wordTimings?.length) existing.wordTimings = segment.wordTimings;
  }

  /**
   * Restore narration after the renderer (and therefore the stage clock) was
   * replaced. The scheduler remains a slave of the clock: it only restarts the
   * current segment at the supplied playhead, it does not start its own timer.
   */
  restorePlayback(timeMs: number, rate: number, playing: boolean): void {
    this.rateValue = Number.isFinite(rate) && rate > 0 ? rate : this.rateValue;
    log("audio", `restaurando narración en ${Math.round(timeMs)} ms (${this.rateValue}×, ${playing})`);
    this.stopCurrent();
    this.staleVoice = false;
    this.applySync(timeMs, playing, true);
  }

  /** Called on every playhead tick (and on seek/pause). */
  sync(timeMs: number, playing: boolean): void {
    this.applySync(timeMs, playing, false);
  }

  private applySync(timeMs: number, playing: boolean, forceRestart: boolean): void {
    const jumped = forceRestart || Math.abs(timeMs - this.timeMs) > SEEK_JUMP_MS;
    this.timeMs = timeMs;
    this.playing = playing;
    const active = this.activeSegment(timeMs);

    if (!playing) {
      if (jumped && this.currentId) this.staleVoice = true;
      this.pauseCurrent();
      if (!active) this.setCaption(null);
      return;
    }
    if (!active) {
      this.stopCurrent();
      this.staleVoice = false;
      this.setCaption(null);
      return;
    }
    if (active.id !== this.currentId) {
      this.stopCurrent();
      this.staleVoice = false;
      this.currentId = active.id;
      this.setCaption(active.text);
      this.startSegment(active, Math.max(0, timeMs - active.t));
      return;
    }
    if (jumped || this.staleVoice) {
      // repeatFromHere / seek inside the segment / renderer swap: never resume
      // stale audio or leave Web Speech silent at a large offset.
      this.staleVoice = false;
      this.restartSegment(active, Math.max(0, timeMs - active.t));
      this.setCaption(active.text);
      return;
    }
    this.resumeCurrent();
    this.setCaption(active.text);
  }

  setRate(rate: number): void {
    const next = Number.isFinite(rate) && rate > 0 ? rate : this.rateValue;
    this.rateValue = next;
    const segment = this.currentId ? this.segments.get(this.currentId) : undefined;
    if (this.currentAudio) this.currentAudio.playbackRate = next;
    // Web Speech honours rate changes on a live utterance in most engines.
    if (segment?.utterance) segment.utterance.rate = next * segment.rate;
    this.correctDrift(segment);
  }

  private activeSegment(timeMs: number): SegmentState | null {
    let found: SegmentState | null = null;
    for (const segment of this.segments.values()) {
      const duration = Math.max(segment.durationMs, estimateNarrationMs(segment.text, segment.rate));
      if (timeMs >= segment.t && timeMs < segment.t + duration) {
        if (!found || segment.t > found.t) found = segment;
      }
    }
    return found;
  }

  /**
   * Start the voice at the beginning of the segment, while the lesson clock
   * keeps its current playhead. Karaoke is anchored at the clock time where the
   * voice actually starts, so `offsetMs` words already spoken are clipped.
   */
  private restartSegment(segment: SegmentState, offsetMs: number): void {
    this.stopVoice();
    this.startSegment(segment, offsetMs);
  }

  private startSegment(segment: SegmentState, offsetMs: number): void {
    this.clearTimers();
    segment.voiceOffsetMs = Math.max(0, offsetMs);
    segment.voiceStartMs = this.timeMs;
    if (segment.url) {
      this.playAudio(segment);
      return;
    }
    if (segment.failed || segment.finished) {
      this.useSpeech(segment);
      return;
    }
    // Audio is still streaming in. Do not cancel this fallback when
    // `audio.start` arrives: a provider may start and never finish.
    this.fallbackTimer = window.setTimeout(() => {
      this.fallbackTimer = null;
      if (this.currentId === segment.id && this.playing && !segment.url && segment.voice === null) {
        log("audio", `sin audio para ${segment.id}; usando voz del navegador`);
        this.useSpeech(segment);
      }
    }, FALLBACK_DELAY_MS);
    this.watchdogTimer = window.setTimeout(() => {
      this.watchdogTimer = null;
      if (
        this.currentId === segment.id &&
        this.playing &&
        !segment.finished &&
        !segment.url &&
        segment.voice === null
      ) {
        log("audio", `TTS sin finalizar para ${segment.id}; voz del navegador de seguridad`);
        this.useSpeech(segment);
      }
    }, TTS_WATCHDOG_MS);
  }

  private playAudio(segment: SegmentState): void {
    if (!segment.url) return;
    const audio = new Audio(segment.url);
    audio.playbackRate = this.rateValue;
    // Restart from the segment start: the clock is already at `voiceStartMs`,
    // so seeking the element to the old position would replay spoken text.
    audio.currentTime = 0;
    this.currentAudio = audio;
    segment.voice = "audio";
    segment.utterance = null;
    this.publishWords(segment, segment.wordTimings);
    void audio.play().catch((cause) => {
      logError("audio", "reproducción bloqueada; se usará la voz del navegador", cause);
      if (this.currentId === segment.id && this.currentAudio === audio) {
        this.stopVoice();
        this.useSpeech(segment);
      }
    });
    this.startDriftTimer(segment);
  }

  private useSpeech(segment: SegmentState): void {
    if (segment.voice) return;
    if (isPiperWebEnabled()) {
      segment.voice = "speech";
      void this.usePiperWeb(segment);
      return;
    }
    const boundaries: Array<{ charIndex: number; atMs: number }> = [];
    const startedAt = performance.now();
    let ended = false;
    const finish = (): void => {
      if (ended || this.currentId !== segment.id) return;
      ended = true;
      this.stopDriftTimer();
      if (boundaries.length > 1) {
        segment.wordTimings = timingsFromBoundaries(segment.text, boundaries);
        this.publishWords(segment, segment.wordTimings);
      }
    };
    const utterance = speakWithBrowser(
      segment.text,
      this.rateValue * segment.rate,
      segment.language,
      (charIndex) => {
        if (this.currentId === segment.id) boundaries.push({ charIndex, atMs: performance.now() - startedAt });
      },
      finish,
      () => finish(),
    );
    if (!utterance) {
      segment.voice = null;
      return;
    }
    segment.utterance = utterance;
    segment.voice = "speech";
    this.startDriftTimer(segment);
  }

  /** Offline/private TTS in the browser; falls back to Web Speech on failure. */
  private async usePiperWeb(segment: SegmentState): Promise<void> {
    try {
      const blob = await synthesizeWithPiperWeb(segment.text, segment.language);
      if (this.currentId !== segment.id || !this.playing) return;
      const url = URL.createObjectURL(blob);
      this.blobUrls.add(url);
      segment.url = url;
      this.stopVoice();
      this.startSegment(segment, Math.max(0, this.timeMs - segment.t));
    } catch (cause) {
      logError("audio", "Piper Web falló; se usará la voz del navegador", cause);
      if (this.currentId !== segment.id || segment.voice !== "speech") return;
      const utterance = speakWithBrowser(segment.text, this.rateValue * segment.rate, segment.language);
      if (utterance) segment.utterance = utterance;
    }
  }

  private publishWords(segment: SegmentState, timings: WordTiming[] | null): void {
    if (!timings?.length || segment.voiceStartMs === null) return;
    const offset = segment.voiceOffsetMs;
    const usable = timings
      .filter((timing) => timing.endMs > offset)
      .map((timing) => ({ ...timing }));
    if (usable.length) this.onWords?.(usable, segment.text, segment.voiceStartMs);
  }

  private startDriftTimer(segment: SegmentState): void {
    this.stopDriftTimer();
    if (typeof window === "undefined") return;
    this.driftTimer = window.setInterval(() => this.correctDrift(segment), DRIFT_CHECK_MS);
  }

  private stopDriftTimer(): void {
    if (this.driftTimer !== null) {
      window.clearInterval(this.driftTimer);
      this.driftTimer = null;
    }
  }

  /** Nudge the voice back in line with the clock; the clock itself is untouched. */
  private correctDrift(segment: SegmentState | undefined): void {
    if (!segment || !this.playing || this.currentId !== segment.id || segment.voiceStartMs === null) return;
    const expectedMs = Math.max(0, this.timeMs - segment.voiceStartMs);
    if (segment.voice === "audio" && this.currentAudio && !this.currentAudio.paused) {
      const actualMs = this.currentAudio.currentTime * 1000;
      const drift = expectedMs - actualMs;
      if (actualMs > 0 && Math.abs(drift) > DRIFT_TOLERANCE_MS) {
        const adjusted = Math.min(2, Math.max(0.5, this.rateValue * (expectedMs / actualMs)));
        this.currentAudio.playbackRate = adjusted;
      }
    } else if (segment.voice === "speech" && segment.utterance) {
      const desired = this.rateValue * segment.rate;
      if (Math.abs(segment.utterance.rate - desired) > 0.01) segment.utterance.rate = desired;
    }
  }

  private pauseCurrent(): void {
    this.currentAudio?.pause();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) window.speechSynthesis.pause();
    }
  }

  private resumeCurrent(): void {
    if (this.currentAudio?.paused) {
      void this.currentAudio.play().catch(() => undefined);
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      if (window.speechSynthesis.paused) window.speechSynthesis.resume();
    }
  }

  /** Cancel the voice but keep the active segment/caption. */
  private stopVoice(): void {
    this.clearTimers();
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    const previous = this.currentId ? this.segments.get(this.currentId) : undefined;
    if (previous) {
      previous.voice = null;
      previous.utterance = null;
      previous.voiceStartMs = null;
    }
  }

  private stopCurrent(): void {
    this.stopVoice();
    this.currentId = null;
  }

  /** Clear fallback/watchdog/drift timers without touching the voice. */
  private clearTimers(): void {
    if (typeof window === "undefined") {
      this.fallbackTimer = null;
      this.watchdogTimer = null;
      this.driftTimer = null;
      return;
    }
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    this.stopDriftTimer();
  }

  private setCaption(text: string | null): void {
    if (text === this.lastCaption) return;
    this.lastCaption = text;
    this.onCaption(text);
  }

  private handle(event: AudioEvent): void {
    log("audio", `evento ${event.type}`, event.type === "audio.chunk" ? event.index : "");
    const segment = this.segments.get(event.segmentId);
    switch (event.type) {
      case "audio.start": {
        if (!segment) return;
        segment.chunks = [];
        segment.streaming = true;
        segment.failed = false;
        segment.format = event.format;
        segment.sampleRate = event.sampleRate;
        segment.channels = event.channels;
        if (segment.url) {
          URL.revokeObjectURL(segment.url);
          this.blobUrls.delete(segment.url);
          segment.url = null;
        }
        // Keep the fallback and the watchdog armed: "start" does not mean
        // "end" will ever arrive.
        break;
      }
      case "audio.chunk": {
        if (!segment) return;
        segment.chunks.push({ index: event.index, data: event.data });
        break;
      }
      case "audio.end": {
        if (!segment) return;
        this.clearTimers();
        segment.streaming = false;
        segment.finished = true;
        if (event.durationMs > 0) segment.durationMs = event.durationMs;
        if (event.wordTimings?.length) {
          segment.wordTimings = event.wordTimings;
          this.publishWords(segment, segment.wordTimings);
        }
        if (segment.chunks.length > 0 && this.buildUrl(segment)) {
          if (this.currentId === segment.id && this.playing && segment.voice === null) {
            this.startSegment(segment, Math.max(0, this.timeMs - segment.t));
          }
        } else if (this.currentId === segment.id && this.playing && segment.voice === null) {
          this.useSpeech(segment);
        }
        break;
      }
      case "audio.error": {
        logError("audio", "error de TTS", event);
        if (!segment) return;
        this.clearTimers();
        segment.failed = true;
        segment.finished = true;
        if (this.currentId === segment.id && this.playing && segment.voice === null) {
          this.useSpeech(segment);
        }
        break;
      }
    }
  }

  private buildUrl(segment: SegmentState): boolean {
    if (segment.url) return true;
    try {
      const bytes = segment.chunks
        .slice()
        .sort((a, b) => a.index - b.index)
        .flatMap((chunk) => Array.from(atob(chunk.data), (character) => character.charCodeAt(0)));
      const pcm = new Uint8Array(bytes);
      const payload = segment.format === "pcm_s16le" ? wrapPcmInWav(pcm, segment.sampleRate, segment.channels) : pcm;
      const blob = new Blob([new Uint8Array(payload)], { type: audioMimeType(segment.format) });
      segment.url = URL.createObjectURL(blob);
      this.blobUrls.add(segment.url);
      return true;
    } catch (cause) {
      logError("audio", "chunk base64 inválido", cause);
      segment.failed = true;
      return false;
    }
  }
}
