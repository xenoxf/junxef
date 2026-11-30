import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const voiceId = process.env.VOICE_ID ?? "es_ES-sharvard-medium";
const voicesDir = process.env.VOICES_DIR ?? join(process.cwd(), "voices");
const repo = process.env.VOICE_HF_REPO ?? "rhasspy/piper-voices";
const [locale = "es_ES", name = "sharvard", quality = "medium"] = voiceId.split("-");
const language = locale.split("_")[0];
const hfDir = process.env.VOICE_HF_PATH
  ? dirname(process.env.VOICE_HF_PATH)
  : `${language}/${locale}/${name}/${quality}`;
const modelFile = `${voiceId}.onnx`;
const configFile = `${voiceId}.onnx.json`;
const base = `https://huggingface.co/${repo}/resolve/main/${hfDir}`;
const modelUrl = process.env.VOICE_URL ?? `${base}/${modelFile}`;
const configUrl = process.env.VOICE_CONFIG_URL ?? `${base}/${configFile}`;

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");
const gitBlobSha1 = (buffer) =>
  createHash("sha1").update(`blob ${buffer.length}\0`).update(buffer).digest("hex");

const exists = async (path) => {
  try {
    return (await stat(path)).size > 0;
  } catch {
    return false;
  }
};

const providerFiles = async () => {
  try {
    const response = await fetch(`https://huggingface.co/api/models/${repo}/tree/main/${hfDir}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return null;
    return new Map((await response.json()).map((file) => [file.path, file]));
  } catch {
    return null;
  }
};

const downloadVerified = async ({ url, path, expected, algorithm, label }) => {
  if (!expected) {
    console.warn(`Aviso: sin checksum publicado para ${label}; integridad NO verificada.`);
  }
  const current = (await exists(path)) ? await readFile(path) : null;
  if (current) {
    if (!expected) {
      console.log(`Ya existe (sin verificar): ${path}`);
      return;
    }
    const actual = algorithm === "sha256" ? sha256(current) : gitBlobSha1(current);
    if (actual === expected) {
      console.log(`Ya existe y verifica (${algorithm}): ${path}`);
      return;
    }
    console.warn(`Checksum distinto en ${path}; se vuelve a descargar.`);
  }

  await mkdir(dirname(path), { recursive: true });
  console.log(`Descargando ${url} …`);
  const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`${response.status} al descargar ${url}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (expected) {
    const actual = algorithm === "sha256" ? sha256(buffer) : gitBlobSha1(buffer);
    if (actual !== expected) {
      throw new Error(`${label}: checksum mismatch (esperado ${expected}, obtenido ${actual})`);
    }
    console.log(`${label}: ${algorithm} verificado (${actual})`);
  }
  await writeFile(path, buffer);
  console.log(`Guardado: ${path} (${(buffer.length / 1024 / 1024).toFixed(1)} MB)`);
};

const files = await providerFiles();
const modelEntry = files?.get(`${hfDir}/${modelFile}`);
const configEntry = files?.get(`${hfDir}/${configFile}`);
const expectedModelSha = process.env.VOICE_SHA256 ?? modelEntry?.lfs?.oid ?? null;
const expectedConfigSha1 = configEntry?.oid ?? null;

if (expectedModelSha) {
  console.log(`Origen del SHA-256 del modelo: ${process.env.VOICE_SHA256 ? "VOICE_SHA256" : "HuggingFace LFS"}`);
} else {
  console.warn(
    "El proveedor no publica SHA-256 para esta voz. Definir VOICE_SHA256 si se conoce; " +
      "la descarga continuará sin verificación (limitación documentada).",
  );
}

await downloadVerified({
  url: modelUrl,
  path: join(voicesDir, modelFile),
  expected: expectedModelSha,
  algorithm: "sha256",
  label: modelFile,
});
await downloadVerified({
  url: configUrl,
  path: join(voicesDir, configFile),
  expected: expectedConfigSha1,
  algorithm: "sha1",
  label: configFile,
});
console.log(`Voz lista. Configura PIPER_MODEL=${join(voicesDir, modelFile)}`);
