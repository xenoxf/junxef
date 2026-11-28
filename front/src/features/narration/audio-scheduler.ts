import {
  estimateNarrationMs,
  type AudioEvent,
  type NarrationSegment,
  type WordTiming,
  type World,
} from "@junxef/shared";
import { NarrationSocket } from "../api/client";
import { log, logDev, logError } from "../debug/log";
import { isPiperWebEnabled, synthesizeWithPiperWeb } from "./piper-web";

const FALLBACK_DELAY_MS = 900;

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

export function speakWithBrowser(
  text: string,
  rate = 1,
  language = "es-ES",
  onBoundary?: (charIndex: number) => void,
): SpeechSynthesisUtterance | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    log("voz", "Web Speech no disponible");
    return null;
  }
  log("voz", `hablando con Web Speech (${text.length} caracteres, ${rate}×, ${language})`);
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.slice(0, 400));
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
  window.speechSynthesis.speak(utterance);
  return utterance;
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
}

const createState = (segment: Pick<NarrationSegment, "id" | "text" | "t"> & {
  durationMs?: number;
  language?: string;
  rate?: number;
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
  finished: false,
  failed: false,
  url: null,
  voice: null,
  utterance: null,
});

/**
 * Plays narration on the lesson clock.
 *
 * The backend can synthesize a segment long before it is due, and the agent
 * usually writes all narration while it is still building the scene. This
 * scheduler therefore buffers per segment and only starts it when the shared
 * playhead reaches `segment.t`. It also falls back to the local browser voice
 * when no audio chunks exist, which is the normal path without an external TTS
 * provider.
 */
export class AudioScheduler {
  private readonly socket = new NarrationSocket();
  private readonly segments = new Map<string, SegmentState>();
  private disconnectFn: (() => void) | null = null;
  private currentId: string | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private readonly blobUrls = new Set<string>();
  private fallbackTimer: number | null = null;
  private timeMs = 0;
  private playing = false;
  private rateValue = 1;
  private lastCaption: string | null = null;

  constructor(
    private readonly onCaption: (text: string | null) => void,
    private readonly rate: () => number,
    private readonly onWords?: (timings: WordTiming[], text: string, startMs: number) => void,
  ) {
    this.rateValue = this.rate();
  }

  connect(token: string): () => void {
    log("audio", "conectando scheduler");
    this.disconnectFn = this.socket.connect(token, (event) => this.handle(event));
    return this.disconnectFn;
  }

  disconnect(): void {
    log("audio", "desconectando scheduler");
    this.stopCurrent();
    this.clearFallback();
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
  }

  /** Called on every playhead tick (and on seek/pause). */
  sync(timeMs: number, playing: boolean): void {
    this.timeMs = timeMs;
    this.playing = playing;
    const active = this.activeSegment(timeMs);

    if (!playing) {
      this.pauseCurrent();
      if (!active) this.setCaption(null);
      return;
    }
    if (!active) {
      this.stopCurrent();
      this.setCaption(null);
      return;
    }
    if (active.id !== this.currentId) {
      this.stopCurrent();
      this.currentId = active.id;
      this.setCaption(active.text);
      this.startSegment(active, Math.max(0, timeMs - active.t));
      return;
    }
    this.resumeCurrent();
    this.setCaption(active.text);
  }

  setRate(rate: number): void {
    this.rateValue = rate;
    if (this.currentAudio) this.currentAudio.playbackRate = rate;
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

  private startSegment(segment: SegmentState, offsetMs: number): void {
    this.clearFallback();
    if (segment.url) {
      this.playAudio(segment, offsetMs);
      return;
    }
    if (segment.failed) {
      this.useSpeech(segment, offsetMs);
      return;
    }
    if (segment.finished) {
      // The provider returned no audio (browser-local TTS): speak now.
      this.useSpeech(segment, offsetMs);
      return;
    }
    // Audio is still streaming in. Give it a moment, then fall back so the
    // lesson is never silently out of sync with the captions.
    this.fallbackTimer = window.setTimeout(() => {
      this.fallbackTimer = null;
      if (this.currentId === segment.id && this.playing && !segment.url) {
        log("audio", `sin audio para ${segment.id}; usando voz del navegador`);
        this.useSpeech(segment, offsetMs);
      }
    }, FALLBACK_DELAY_MS);
  }

  private playAudio(segment: SegmentState, offsetMs: number): void {
    if (!segment.url) return;
    if (offsetMs >= segment.durationMs) return;
    const audio = new Audio(segment.url);
    audio.playbackRate = this.rateValue;
    audio.currentTime = Math.max(0, offsetMs / 1000);
    this.currentAudio = audio;
    segment.voice = "audio";
    void audio.play().catch((cause) => {
      logError("audio", "reproducción bloqueada; se usará la voz del navegador", cause);
      if (this.currentId === segment.id) this.useSpeech(segment, offsetMs);
    });
  }

  private useSpeech(segment: SegmentState, offsetMs: number): void {
    if (segment.voice === "speech" || segment.voice === "audio") return;
    // Neither browser speech nor local WASM can seek into a sentence reliably.
    if (offsetMs > 1500) {
      segment.voice = "speech";
      return;
    }
    if (isPiperWebEnabled()) {
      segment.voice = "speech";
      void this.usePiperWeb(segment, offsetMs);
      return;
    }
    const boundaries: Array<{ charIndex: number; atMs: number }> = [];
    const startedAt = performance.now();
    const utterance = speakWithBrowser(segment.text, this.rateValue * segment.rate, segment.language, (charIndex) => {
      boundaries.push({ charIndex, atMs: performance.now() - startedAt });
    });
    if (!utterance) return;
    utterance.onend = () => {
      if (boundaries.length > 1) this.onWords?.(timingsFromBoundaries(segment.text, boundaries), segment.text, segment.t);
    };
    segment.utterance = utterance;
    segment.voice = "speech";
  }

  /** Offline/private TTS in the browser; falls back to Web Speech on failure. */
  private async usePiperWeb(segment: SegmentState, offsetMs: number): Promise<void> {
    try {
      const blob = await synthesizeWithPiperWeb(segment.text, segment.language);
      if (this.currentId !== segment.id) return;
      const url = URL.createObjectURL(blob);
      this.blobUrls.add(url);
      segment.url = url;
      segment.voice = "audio";
      this.playAudio(segment, Math.min(offsetMs, 100));
    } catch (cause) {
      logError("audio", "Piper Web falló; se usará la voz del navegador", cause);
      const utterance = speakWithBrowser(segment.text, this.rateValue * segment.rate, segment.language);
      if (utterance) segment.utterance = utterance;
    }
  }

  private pauseCurrent(): void {
    this.currentAudio?.pause();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      if (window.speechSynthesis.speaking) window.speechSynthesis.pause();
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

  private stopCurrent(): void {
    this.clearFallback();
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
    }
    this.currentId = null;
  }

  private clearFallback(): void {
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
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
        this.clearFallback();
        break;
      }
      case "audio.chunk": {
        if (!segment) return;
        segment.chunks.push({ index: event.index, data: event.data });
        break;
      }
      case "audio.end": {
        if (!segment) return;
        segment.streaming = false;
        segment.finished = true;
        if (event.durationMs > 0) segment.durationMs = event.durationMs;
        if (event.wordTimings?.length) this.onWords?.(event.wordTimings, segment.text, segment.t);
        if (segment.chunks.length > 0) {
          this.buildUrl(segment);
          if (this.currentId === segment.id && this.playing && segment.voice !== "audio") {
            this.playAudio(segment, Math.max(0, this.timeMs - segment.t));
          }
        } else if (this.currentId === segment.id && this.playing && segment.voice !== "speech") {
          this.useSpeech(segment, Math.max(0, this.timeMs - segment.t));
        }
        break;
      }
      case "audio.error": {
        logError("audio", "error de TTS", event);
        if (!segment) return;
        segment.failed = true;
        segment.finished = true;
        if (this.currentId === segment.id && this.playing) {
          this.useSpeech(segment, Math.max(0, this.timeMs - segment.t));
        }
        break;
      }
    }
  }

  private buildUrl(segment: SegmentState): void {
    if (segment.url) return;
    try {
      const bytes = segment.chunks
        .slice()
        .sort((a, b) => a.index - b.index)
        .flatMap((chunk) => Array.from(atob(chunk.data), (character) => character.charCodeAt(0)));
      const blob = new Blob([new Uint8Array(bytes)], { type: "audio/mpeg" });
      segment.url = URL.createObjectURL(blob);
    } catch (cause) {
      logError("audio", "chunk base64 inválido", cause);
      segment.failed = true;
    }
  }
}
