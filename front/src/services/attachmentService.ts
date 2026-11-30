import type { ChatAttachment } from "../types/chat";

const MAX_IMAGE_BYTES = 12_000_000;
const MAX_TEXT_BYTES = 4_000_000;
const MAX_PDF_BYTES = 12_000_000;
const MAX_TEXT_CHARS = 60_000;
const SAFE_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const BACKEND_IMAGE_DATA_URL_LIMIT = 7_500_000;

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "mdx", "csv", "tsv", "json", "jsonl", "xml", "yaml", "yml",
  "toml", "ini", "cfg", "conf", "env", "log", "sql", "html", "htm", "css", "scss", "sass",
  "less", "js", "mjs", "cjs", "jsx", "ts", "tsx", "py", "rb", "rs", "go", "java", "kt",
  "kts", "c", "h", "cpp", "hpp", "cc", "cxx", "cs", "php", "swift", "sh", "bash", "zsh",
  "ps1", "bat", "r", "lua", "pl", "scala", "dart", "vue", "svelte", "astro", "graphql",
  "gql", "proto", "tex", "rtf", "org", "rst", "adoc", "diff", "patch",
]);

const TEXT_MIME_PREFIXES = ["text/"];
const TEXT_MIME_EXACT = new Set([
  "application/json", "application/ld+json", "application/xml", "application/javascript",
  "application/x-javascript", "application/typescript", "application/x-sh", "application/sql",
  "application/x-yaml", "application/yaml", "application/toml", "application/x-httpd-php",
]);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function newId(): string {
  return `att_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

function isTextFile(file: File): boolean {
  if (TEXT_MIME_PREFIXES.some((prefix) => file.type.startsWith(prefix))) return true;
  if (TEXT_MIME_EXACT.has(file.type)) return true;
  return TEXT_EXTENSIONS.has(extensionOf(file.name));
}

function isPdf(file: File): boolean {
  return file.type === "application/pdf" || extensionOf(file.name) === "pdf";
}

function readAsDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("No se pudo leer el archivo"));
    reader.readAsDataURL(file);
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("No se pudo cargar la imagen"));
    image.src = url;
  });
}

async function convertImageToSafePng(file: File, originalUrl: string): Promise<string> {
  const image = await loadImage(originalUrl);
  const maxDimension = 2048;
  const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
  const width = Math.max(1, Math.round((image.naturalWidth || 1) * scale));
  const height = Math.max(1, Math.round((image.naturalHeight || 1) * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo procesar la imagen");
  context.drawImage(image, 0, 0, width, height);
  let dataUrl = canvas.toDataURL("image/png");
  if (dataUrl.length > BACKEND_IMAGE_DATA_URL_LIMIT) {
    dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  }
  return dataUrl;
}

async function imageAttachment(file: File): Promise<ChatAttachment> {
  const rawUrl = await readAsDataUrl(file);
  let dataUrl = rawUrl;
  if (!SAFE_IMAGE_TYPES.has(file.type) || rawUrl.length > BACKEND_IMAGE_DATA_URL_LIMIT) {
    try {
      dataUrl = await convertImageToSafePng(file, rawUrl);
    } catch {
      dataUrl = rawUrl;
    }
  }
  const previewUrl = SAFE_IMAGE_TYPES.has(file.type) || file.type.startsWith("image/") ? rawUrl : undefined;
  return {
    id: newId(),
    name: file.name || "imagen",
    kind: "image",
    mimeType: file.type || "image/png",
    size: file.size,
    imageDataUrl: dataUrl,
    previewUrl: previewUrl ?? dataUrl,
    status: "ready",
  };
}

async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data }).promise;
  const parts: string[] = [];
  const pageCount = Math.min(pdf.numPages, 100);
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (pageText) parts.push(`[Página ${pageNumber}] ${pageText}`);
    if (parts.join("\n").length > MAX_TEXT_CHARS) break;
  }
  await pdf.cleanup();
  return parts.join("\n").slice(0, MAX_TEXT_CHARS);
}

export async function fileToAttachment(file: File): Promise<ChatAttachment> {
  const base = { id: newId(), name: file.name || "archivo", mimeType: file.type, size: file.size };

  if (file.type.startsWith("image/")) {
    if (file.size > MAX_IMAGE_BYTES) {
      return { ...base, kind: "image", status: "error", error: "La imagen es demasiado grande (máx. 12 MB)." };
    }
    try {
      return await imageAttachment(file);
    } catch (cause) {
      return { ...base, kind: "image", status: "error", error: cause instanceof Error ? cause.message : "No se pudo leer la imagen." };
    }
  }

  if (isPdf(file)) {
    if (file.size > MAX_PDF_BYTES) {
      return { ...base, kind: "file", status: "error", error: "El PDF es demasiado grande (máx. 12 MB)." };
    }
    try {
      const text = await extractPdfText(file);
      if (text.length === 0) {
        return { ...base, kind: "file", status: "error", error: "No se pudo extraer texto del PDF (puede ser un escaneo)." };
      }
      return { ...base, kind: "text", status: "ready", text };
    } catch (cause) {
      return { ...base, kind: "file", status: "error", error: cause instanceof Error ? cause.message : "No se pudo leer el PDF." };
    }
  }

  if (isTextFile(file)) {
    if (file.size > MAX_TEXT_BYTES) {
      return { ...base, kind: "text", status: "error", error: "El archivo de texto es demasiado grande (máx. 4 MB)." };
    }
    try {
      const text = (await file.text()).slice(0, MAX_TEXT_CHARS);
      return { ...base, kind: "text", status: "ready", text };
    } catch (cause) {
      return { ...base, kind: "text", status: "error", error: cause instanceof Error ? cause.message : "No se pudo leer el archivo." };
    }
  }

  return { ...base, kind: "file", status: "error", error: "Formato no soportado. Usa imágenes, PDF o archivos de texto." };
}

export function attachmentPromptText(attachments: ChatAttachment[]): string {
  const ready = attachments.filter((attachment) => attachment.status === "ready");
  const sections: string[] = [];
  for (const attachment of ready) {
    if (attachment.kind === "text" && attachment.text) {
      sections.push(`--- Archivo adjunto: ${attachment.name} ---\n${attachment.text}\n--- Fin de ${attachment.name} ---`);
    } else if (attachment.kind === "image") {
      sections.push(`[Imagen adjunta: ${attachment.name}]`);
    }
  }
  return sections.join("\n\n");
}

export function attachmentImageDataUrls(attachments: ChatAttachment[]): string[] {
  return attachments
    .filter((attachment) => attachment.status === "ready" && attachment.kind === "image" && attachment.imageDataUrl)
    .map((attachment) => attachment.imageDataUrl!)
    .slice(0, 8);
}
