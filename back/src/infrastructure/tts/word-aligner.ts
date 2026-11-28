import type { WordTiming } from "@junxef/shared";

type Aligner = {
  align: (
    waveform: Float32Array,
    sampleRate: number,
    words: string[],
  ) => Promise<Array<{ word: string; start: number; end: number; score?: number }>>;
  dispose: () => Promise<void>;
};

let alignerPromise: Promise<Aligner> | null = null;

const getAligner = async (): Promise<Aligner> => {
  alignerPromise ??= import("mms-forced-align").then(async (module) => {
    const quantized = process.env.FORCED_ALIGNMENT_QUANTIZED !== "false";
    const created = await module.createAligner({ quantized });
    return created as unknown as Aligner;
  });
  return alignerPromise;
};

const stripDiacritics = (word: string): string =>
  word
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ñ", "n")
    .replaceAll("Ñ", "n")
    .toLowerCase();

/** El vocabulario MMS es [a-z']: devolvemos solo tokens alineables y su índice original. */
export const alignableWords = (text: string): Array<{ index: number; word: string }> =>
  text
    .split(/\s+/)
    .map((word, index) => ({ index, word: stripDiacritics(word).replace(/[^a-z']/g, "") }))
    .filter((entry) => entry.word.length > 0);

/** Decodifica PCM s16le desde un WAV, localizando el chunk `data`. */
export const decodePcm16 = (wav: Buffer): Float32Array => {
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const id = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === "data") {
      const samples = Math.floor(Math.min(size, wav.length - start) / 2);
      const pcm = new Float32Array(samples);
      for (let index = 0; index < samples; index++) pcm[index] = wav.readInt16LE(start + index * 2) / 32768;
      return pcm;
    }
    offset = start + size + (size % 2);
  }
  return new Float32Array(0);
};

export const resample = (input: Float32Array, from: number, to = 16_000): Float32Array => {
  if (from === to || input.length === 0) return input;
  const length = Math.max(1, Math.floor((input.length / from) * to));
  const output = new Float32Array(length);
  const ratio = from / to;
  for (let index = 0; index < length; index++) {
    const position = index * ratio;
    const left = Math.floor(position);
    const right = Math.min(input.length - 1, left + 1);
    const fraction = position - left;
    output[index] = input[left]! * (1 - fraction) + input[right]! * fraction;
  }
  return output;
};

/**
 * Alineación forzada real (MMS CTC Viterbi). Requiere `FORCED_ALIGNMENT=on`
 * y descarga el modelo una vez (~317 MB int8). Devuelve null si no está
 * activada o falla, para que el llamador use la estimación de respaldo.
 * Los pesos del modelo son CC-BY-NC-4.0: revisar licencia antes de uso comercial.
 */
export const alignWords = async (
  wav: Buffer,
  text: string,
  sampleRate: number,
): Promise<WordTiming[] | null> => {
  if (process.env.FORCED_ALIGNMENT !== "on") return null;
  const entries = alignableWords(text);
  if (entries.length === 0) return null;
  try {
    const aligner = await getAligner();
    const waveform = resample(decodePcm16(wav), sampleRate);
    if (waveform.length === 0) return null;
    const result = await aligner.align(waveform, 16_000, entries.map((entry) => entry.word));
    const originals = text.split(/\s+/);
    const timings = new Map<number, WordTiming>();
    for (let index = 0; index < result.length; index++) {
      const timing = result[index]!;
      const originalIndex = entries[index]?.index;
      if (originalIndex === undefined) continue;
      timings.set(originalIndex, {
        word: originals[originalIndex] ?? timing.word,
        startMs: Math.round(timing.start * 1000),
        endMs: Math.round(timing.end * 1000),
      });
    }
    // Los tokens sin vocales (números, símbolos) heredan el hueco vecino.
    let previous = 0;
    for (let index = 0; index < originals.length; index++) {
      const exact = timings.get(index);
      if (exact) {
        previous = exact.endMs;
        continue;
      }
      const next = [...timings.entries()].find(([position]) => position > index)?.[1];
      timings.set(index, {
        word: originals[index] ?? "",
        startMs: previous,
        endMs: next?.startMs ?? previous + 120,
      });
    }
    return [...timings.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, timing]) => timing);
  } catch {
    return null;
  }
};
