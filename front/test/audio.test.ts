import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioEvent, NarrationSegment, WordTiming } from "@junxef/shared";
import {
  AudioScheduler,
  audioMimeType,
  speakWithBrowser,
  timingsFromBoundaries,
  wrapPcmInWav,
} from "../src/services/narration/audioScheduler";

describe("karaoke word timings", () => {
  it("convierte los eventos onboundary de Web Speech en intervalos por palabra", () => {
    const timings = timingsFromBoundaries("Hola mundo, otra vez", [
      { charIndex: 0, atMs: 100 },
      { charIndex: 5, atMs: 420 },
      { charIndex: 12, atMs: 700 },
      { charIndex: 17, atMs: 900 },
    ]);
    expect(timings.map((timing) => timing.word)).toEqual(["Hola", "mundo,", "otra", "vez"]);
    expect(timings[0]?.startMs).toBe(100);
    expect(timings[1]?.startMs).toBe(420);
    expect(timings[1]?.endMs).toBe(700);
  });

  it("rellena huecos cuando el navegador no emite límites", () => {
    const timings = timingsFromBoundaries("uno dos tres", [{ charIndex: 0, atMs: 50 }]);
    expect(timings).toHaveLength(3);
    expect(timings[1]?.startMs).toBeGreaterThanOrEqual(50);
  });
});

class FakeUtterance {
  text: string;
  lang = "";
  rate = 1;
  voice: unknown = null;
  onboundary: ((event: { charIndex: number }) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

class FakeAudio {
  static instances: FakeAudio[] = [];
  playbackRate = 1;
  currentTime = 0;
  paused = true;
  play = vi.fn(async () => {
    this.paused = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });

  constructor(readonly src: string) {
    FakeAudio.instances.push(this);
  }
}

interface Spoken {
  text: string;
  rate: number;
  utterance: FakeUtterance;
}

const spoken: Spoken[] = [];
const createdBlobs: Blob[] = [];
let speech: {
  speaking: boolean;
  paused: boolean;
  speak: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
  getVoices: ReturnType<typeof vi.fn>;
};

const segment = (overrides: Partial<NarrationSegment> = {}): NarrationSegment => ({
  id: "s1",
  text: "Hola mundo otra vez",
  t: 1000,
  durationMs: 8000,
  rate: 1,
  language: "es-ES",
  status: "done",
  ...overrides,
});

const worldFor = (...segments: NarrationSegment[]) => ({ narration: segments }) as never;
const emit = (scheduler: AudioScheduler, event: AudioEvent): void => {
  (scheduler as unknown as { handle: (event: AudioEvent) => void }).handle(event);
};

beforeEach(() => {
  vi.useFakeTimers();
  spoken.length = 0;
  createdBlobs.length = 0;
  FakeAudio.instances = [];
  speech = {
    speaking: false,
    paused: false,
    speak: vi.fn((utterance: FakeUtterance) => {
      speech.speaking = true;
      spoken.push({ text: utterance.text, rate: utterance.rate, utterance });
    }),
    cancel: vi.fn(() => {
      speech.speaking = false;
      speech.paused = false;
    }),
    pause: vi.fn(() => {
      speech.paused = true;
    }),
    resume: vi.fn(() => {
      speech.paused = false;
    }),
    getVoices: vi.fn(() => []),
  };
  vi.stubGlobal("window", {
    setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    setInterval: (...args: Parameters<typeof setInterval>) => setInterval(...args),
    clearInterval: (id: ReturnType<typeof setInterval>) => clearInterval(id),
    speechSynthesis: speech,
  });
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  vi.stubGlobal("Audio", FakeAudio);
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob: Blob | MediaSource) => {
    createdBlobs.push(blob as Blob);
    return `blob:${createdBlobs.length}`;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("seek / repetir desde aquí", () => {
  it("reinicia Web Speech desde el principio al hacer un seek dentro del segmento", () => {
    const scheduler = new AudioScheduler(() => undefined, () => 1);
    scheduler.setWorld(worldFor(segment()));

    scheduler.sync(1000, true);
    expect(spoken).toHaveLength(1);
    // offset > 1500 ms used to leave the utterance silent altogether.
    scheduler.sync(3500, true);

    expect(spoken).toHaveLength(2);
    expect(spoken[1]?.text).toBe("Hola mundo otra vez");
    expect(spoken[1]?.utterance.onend).toBeTypeOf("function");
  });

  it("reinicia el <audio> desde 0 en lugar de reanudar su posición antigua", () => {
    const words: WordTiming[] = [
      { word: "Hola", startMs: 0, endMs: 400 },
      { word: "mundo", startMs: 2200, endMs: 2600 },
      { word: "otra", startMs: 2600, endMs: 3200 },
    ];
    const reports: Array<{ words: WordTiming[]; startMs: number }> = [];
    const scheduler = new AudioScheduler(
      () => undefined,
      () => 1,
      (timings, _text, startMs) => reports.push({ words: timings, startMs }),
    );
    scheduler.setWorld(worldFor(segment({ status: "pending" })));
    scheduler.sync(1000, true);

    emit(scheduler, { type: "audio.start", segmentId: "s1", format: "mp3", sampleRate: 24000, channels: 1 });
    emit(scheduler, {
      type: "audio.chunk",
      segmentId: "s1",
      index: 0,
      data: btoa(String.fromCharCode(1, 2, 3, 4)),
    });
    emit(scheduler, { type: "audio.end", segmentId: "s1", durationMs: 8000, wordTimings: words });

    expect(FakeAudio.instances).toHaveLength(1);
    expect(FakeAudio.instances[0]?.currentTime).toBe(0);
    expect(spoken).toHaveLength(0);

    scheduler.sync(3000, true); // repeatFromHere / seek -> offset 2000 ms

    expect(FakeAudio.instances).toHaveLength(2);
    expect(FakeAudio.instances[1]?.currentTime).toBe(0);
    expect(spoken).toHaveLength(0);
    const last = reports.at(-1);
    expect(last?.startMs).toBe(3000); // karaoke anclado al inicio real de la voz
    expect(last?.words.map((word) => word.word)).toEqual(["mundo", "otra"]);
  });

  it("restorePlayback restaura velocidad y voz tras cambiar de renderer", () => {
    const scheduler = new AudioScheduler(() => undefined, () => 1);
    scheduler.setWorld(worldFor(segment()));
    scheduler.sync(1000, true);
    expect(spoken).toHaveLength(1);

    scheduler.restorePlayback(2500, 1.5, true);

    expect(spoken).toHaveLength(2);
    expect(spoken[1]?.rate).toBe(1.5);
  });
});

describe("formato de audio y voz", () => {
  it("etiqueta cada formato con su MIME correcto y envuelve PCM en WAV", () => {
    expect(audioMimeType("mp3")).toBe("audio/mpeg");
    expect(audioMimeType("opus")).toBe("audio/ogg; codecs=opus");
    expect(audioMimeType("pcm_s16le")).toBe("audio/wav");

    const wav = wrapPcmInWav(new Uint8Array([1, 2, 3, 4]), 22050, 1);
    expect(wav).toHaveLength(48);
    const view = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
    expect(view.getUint32(24, true)).toBe(22050);
    expect(view.getUint16(34, true)).toBe(16);
  });

  it("usa el formato de audio.start para el blob generado", () => {
    const scheduler = new AudioScheduler(() => undefined, () => 1);
    scheduler.setWorld(worldFor(segment({ status: "pending" })));
    scheduler.sync(1000, true);
    emit(scheduler, { type: "audio.start", segmentId: "s1", format: "opus", sampleRate: 48000, channels: 1 });
    emit(scheduler, { type: "audio.chunk", segmentId: "s1", index: 0, data: btoa(String.fromCharCode(9, 8, 7)) });
    emit(scheduler, { type: "audio.end", segmentId: "s1", durationMs: 2000 });

    expect(createdBlobs).toHaveLength(1);
    expect(createdBlobs[0]?.type).toBe("audio/ogg; codecs=opus");
    expect(createdBlobs[0]?.size).toBe(3);
  });

  it("registra onend antes de speak() y no trunca el texto", () => {
    const text = "palabra ".repeat(80);
    let ended = false;
    const utterance = speakWithBrowser(text, 1, "es-ES", undefined, () => {
      ended = true;
    });

    expect(utterance).toBeTruthy();
    const spokenUtt = speech.speak.mock.calls[0]?.[0] as FakeUtterance;
    expect(spokenUtt.text).toBe(text); // 400 chars era el límite anterior
    expect(spokenUtt.onend).toBeTypeOf("function");
    spokenUtt.onend?.();
    expect(ended).toBe(true);
  });

  it("mantiene el fallback si TTS empezó pero nunca termina", () => {
    const scheduler = new AudioScheduler(() => undefined, () => 1);
    scheduler.setWorld(worldFor(segment({ status: "pending" })));
    scheduler.sync(1000, true);
    emit(scheduler, { type: "audio.start", segmentId: "s1", format: "mp3", sampleRate: 24000, channels: 1 });

    vi.advanceTimersByTime(9000);

    expect(spoken).toHaveLength(1);
    expect(FakeAudio.instances).toHaveLength(0);
  });
});
