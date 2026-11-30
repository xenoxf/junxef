/**
 * Piper en el navegador (WASM/ONNX) como modo offline/privado.
 * El módulo se carga solo cuando el usuario lo activa: el bundle inicial no paga el coste.
 */

type PiperModule = {
  predict: (input: { text: string; voiceId: string }) => Promise<Blob | ArrayBuffer | Uint8Array>;
};

const PREF_KEY = "junxef.tts.engine";
const VOICE_KEY = "junxef.tts.piperVoice";

let modulePromise: Promise<PiperModule> | null = null;

const loadModule = (): Promise<PiperModule> => {
  modulePromise ??= import("@mintplex-labs/piper-tts-web").then((loaded) => loaded as unknown as PiperModule);
  return modulePromise;
};

export const isPiperWebEnabled = (): boolean => {
  if (typeof localStorage === "undefined") return false;
  return localStorage.getItem(PREF_KEY) === "piper";
};

export const setPiperWebEnabled = (enabled: boolean): void => {
  localStorage.setItem(PREF_KEY, enabled ? "piper" : "browser");
};

export const configuredPiperVoice = (language = "es-ES"): string =>
  localStorage.getItem(VOICE_KEY) ?? (language.toLowerCase().startsWith("es") ? "es_ES-sharvard-medium" : "en_US-amy-medium");

export const synthesizeWithPiperWeb = async (text: string, language = "es-ES"): Promise<Blob> => {
  const module = await loadModule();
  const voiceId = configuredPiperVoice(language);
  // Texto completo: los timings/karaoke se calculan sobre el segmento original.
  const output = await module.predict({ text, voiceId });
  if (output instanceof Blob) return new Blob([output], { type: "audio/wav" });
  return new Blob([output as BlobPart], { type: "audio/wav" });
};
