import { z } from "zod";

export const MAX_IMAGE_DATA_URL_LENGTH = 8_000_000;

export const imageDataUrlSchema = z
  .string()
  .max(MAX_IMAGE_DATA_URL_LENGTH)
  .refine(isSafeImageDataUrl, { message: "imageDataUrl must be a safe PNG, JPEG or WebP data URL" });

export function isSafeImageDataUrl(value: string): boolean {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(value);
  if (!match?.[2]) return false;
  const payload = match[2].replace(/\s/g, "");
  if (payload.length === 0 || payload.length % 4 !== 0 || !/^[A-Za-z0-9+/=]+$/.test(payload)) return false;

  const buffer = Buffer.from(payload, "base64");
  if (buffer.toString("base64").replace(/=+$/, "") !== payload.replace(/=+$/, "")) return false;
  const kind = match[1]!.toLowerCase();
  if (kind === "png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (kind === "jpeg") return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  return buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
}
