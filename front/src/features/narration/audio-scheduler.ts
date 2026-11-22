import type { AudioEvent } from "@junxef/shared";
import { NarrationSocket } from "../api/client";

export function speakWithBrowser(text: string, rate = 1): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.slice(0, 220));
  utterance.lang = "es-ES";
  utterance.rate = rate;
  window.speechSynthesis.speak(utterance);
}

interface BufferedChunk {
  index: number;
  data: string;
}

export class AudioScheduler {
  private socket = new NarrationSocket();
  private chunks: BufferedChunk[] = [];
  private segmentId: string | null = null;
  private disconnectFn: (() => void) | null = null;
  private readonly texts = new Map<string, string>();

  constructor(
    private readonly onFallback: (text: string) => void,
    private readonly rate: () => number,
  ) {}

  connect(token: string): () => void {
    this.disconnectFn = this.socket.connect(token, (event) => this.handle(event));
    return this.disconnectFn;
  }

  disconnect(): void {
    this.disconnectFn?.();
    this.disconnectFn = null;
  }

  remember(segmentId: string, text: string): void {
    this.texts.set(segmentId, text);
  }

  private handle(event: AudioEvent): void {
    switch (event.type) {
      case "audio.start":
        this.chunks = [];
        this.segmentId = event.segmentId;
        break;
      case "audio.chunk":
        this.chunks.push({ index: event.index, data: event.data });
        break;
      case "audio.end": {
        if (this.chunks.length > 0) {
          this.playBuffered();
        } else {
          const text = this.segmentId ? this.texts.get(this.segmentId) : undefined;
          if (text) this.onFallback(text);
        }
        this.chunks = [];
        break;
      }
      case "audio.error": {
        const text = this.segmentId ? this.texts.get(this.segmentId) : undefined;
        if (text) this.onFallback(text);
        break;
      }
    }
  }

  private playBuffered(): void {
    const bytes = this.chunks
      .sort((a, b) => a.index - b.index)
      .flatMap((chunk) => Array.from(atob(chunk.data), (character) => character.charCodeAt(0)));
    const blob = new Blob([new Uint8Array(bytes)], { type: "audio/mpeg" });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.playbackRate = this.rate();
    void audio.play().finally(() => URL.revokeObjectURL(url));
  }
}
