/**
 * Descarga una voz Piper gratuita para el modo TTS local del servidor.
 * Gratis y opcional: sin voz, la app usa Web Speech y sigue siendo funcional.
 *
 * Uso:
 *   node scripts/bootstrap-voices.mjs                       # es_ES-sharvard-medium a ./voices
 *   VOICES_DIR=/voices VOICE_ID=es_ES-sharvard-medium node scripts/bootstrap-voices.mjs
 *
 * Las voces viven en rhasspy/piper-voices (repositorio MIT); el MODEL_CARD de
 * cada voz indica la licencia de su dataset (Sharvard: CC BY 3.0). Revisa la
 * licencia concreta antes de redistribuir la voz en un producto comercial.
 */
import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const voiceId = process.env.VOICE_ID ?? "es_ES-sharvard-medium";
const voicesDir = process.env.VOICES_DIR ?? join(process.cwd(), "voices");
const base = `https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/sharvard/medium`;
const modelUrl = process.env.VOICE_URL ?? `${base}/${voiceId}.onnx`;
const configUrl = process.env.VOICE_CONFIG_URL ?? `${base}/${voiceId}.onnx.json`;

const exists = async (path) => {
  try {
    return (await stat(path)).size > 0;
  } catch {
    return false;
  }
};

const download = async (url, path) => {
  if (await exists(path)) {
    console.log(`Ya existe: ${path}`);
    return;
  }
  await mkdir(dirname(path), { recursive: true });
  console.log(`Descargando ${url} …`);
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`${response.status} al descargar ${url}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  await writeFile(path, buffer);
  console.log(`Guardado: ${path} (${(buffer.length / 1024 / 1024).toFixed(1)} MB)`);
};

await download(modelUrl, join(voicesDir, `${voiceId}.onnx`));
await download(configUrl, join(voicesDir, `${voiceId}.onnx.json`));
console.log(`Voz lista. Configura PIPER_MODEL=${join(voicesDir, `${voiceId}.onnx`)}`);
