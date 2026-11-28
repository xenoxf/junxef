import { describe, expect, it } from "vitest";
import { alignWords, alignableWords, decodePcm16, resample } from "../src/infrastructure/tts/word-aligner.js";

const wav = (): Buffer => {
  const samples = 100;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write("RIFF", 0, "ascii");
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(22050, 24);
  buffer.writeUInt32LE(44100, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index++) buffer.writeInt16LE(index * 100 - 5000, 44 + index * 2);
  return buffer;
};

describe("word aligner helpers", () => {
  it("normaliza palabras para el vocabulario MMS", () => {
    expect(alignableWords("Hola, señor 2024; ¡mundo!")).toEqual([
      { index: 0, word: "hola" },
      { index: 1, word: "senor" },
      { index: 3, word: "mundo" },
    ]);
  });

  it("decodifica PCM y remuestrea a 16 kHz", () => {
    const pcm = decodePcm16(wav());
    expect(pcm.length).toBe(100);
    expect(pcm[0]).toBeCloseTo(-5000 / 32768, 5);
    expect(resample(pcm, 22050).length).toBe(Math.floor((100 / 22050) * 16000));
  });

  it("no alinea si no está activado (usa la estimación de respaldo)", async () => {
    delete process.env.FORCED_ALIGNMENT;
    expect(await alignWords(wav(), "hola mundo", 22050)).toBeNull();
  });
});
