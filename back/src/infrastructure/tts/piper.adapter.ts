import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WordTiming } from "@junxef/shared";
import type { TtsChunk, TtsPort, TtsRequest, TtsResult } from "../../domain/tts-port.js";
import { alignWords } from "./word-aligner.js";

const CHUNK_BYTES = 16_384;

/** Timings estimados: Piper no expone alineación palabra por palabra. */
export const estimateWordTimings = (text: string, durationMs: number): WordTiming[] => {
  const words = text
    .split(/\s+/)
    .map((word) => word.trim())
    .filter(Boolean);
  if (words.length === 0 || durationMs <= 0) return [];
  const weights = words.map((word) => word.length + (/[.,;:!?]$/.test(word) ? 3 : 0));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  let cursor = 0;
  return words.map((word, index) => {
    const span = Math.max(60, Math.round((weights[index]! / total) * durationMs));
    const startMs = cursor;
    cursor = Math.min(durationMs, cursor + span);
    return { word, startMs, endMs: cursor };
  });
};

const readSampleRate = (wav: Buffer): number => {
  if (wav.length < 28 || wav.toString("ascii", 0, 4) !== "RIFF") return 22_050;
  const rate = wav.readUInt32LE(24);
  return Number.isFinite(rate) && rate > 0 ? rate : 22_050;
};

export class PiperTtsAdapter implements TtsPort {
  readonly provider = "piper";

  constructor(
    private readonly binary = process.env.PIPER_BINARY ?? "piper",
    private readonly model = process.env.PIPER_MODEL ?? "",
  ) {}

  get configured(): boolean {
    return Boolean(this.model);
  }

  async synthesize(request: TtsRequest): Promise<TtsResult> {
    if (!this.model) throw new Error("PIPER_MODEL no está configurado");
    const dir = await mkdtemp(join(tmpdir(), "junxef-piper-"));
    const output = join(dir, "speech.wav");
    try {
      const code = await new Promise<number>((resolve, reject) => {
        const child = spawn(this.binary, ["--model", this.model, "--output_file", output], {
          stdio: ["pipe", "ignore", "pipe"],
        });
        let stderr = "";
        child.stderr.on("data", (chunk: Buffer) => {
          stderr += chunk.toString();
        });
        child.on("error", reject);
        child.on("close", (value) => {
          if (value !== 0 && stderr) reject(new Error(stderr.slice(-300)));
          else resolve(value ?? 1);
        });
        child.stdin.end(request.text);
      });
      if (code !== 0) throw new Error(`Piper terminó con código ${code}`);
      const wav = await readFile(output);
      if (wav.length < 44) throw new Error("Piper no produjo audio");
      const sampleRate = readSampleRate(wav);
      const estimatedMs = Math.round(((wav.length - 44) / (sampleRate * 2)) * 1000);
      const aligned = await alignWords(wav, request.text, sampleRate);
      const timings = aligned ?? estimateWordTimings(request.text, estimatedMs);
      const chunks: TtsChunk[] = [];
      for (let index = 0, offset = 44; offset < wav.length; index++, offset += CHUNK_BYTES) {
        chunks.push({ index, data: wav.subarray(offset, Math.min(offset + CHUNK_BYTES, wav.length)) });
      }
      return {
        provider: this.provider,
        format: "pcm_s16le",
        sampleRate,
        chunks: (async function* () {
          for (const chunk of chunks) yield chunk;
        })(),
        wordTimings: timings,
        durationMs: Math.max(900, estimatedMs),
      };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
