import { DEFAULT_SCENE_BACKGROUND } from "@junxef/shared";

/**
 * The workspace is a light paper surface. Agents may ask for a dark scene, but
 * that turns the explanation area into a black block, so dark values are
 * mapped back to the paper tone while light custom colours are respected.
 */
export function sceneBackground(value: string | undefined): string {
  if (!value) return DEFAULT_SCENE_BACKGROUND;
  const hex = value.trim();
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!match) return DEFAULT_SCENE_BACKGROUND;
  const raw = match[1]!;
  const full = raw.length === 3 ? [...raw].map((char) => char + char).join("") : raw;
  const red = Number.parseInt(full.slice(0, 2), 16);
  const green = Number.parseInt(full.slice(2, 4), 16);
  const blue = Number.parseInt(full.slice(4, 6), 16);
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return luminance < 0.55 ? DEFAULT_SCENE_BACKGROUND : hex;
}
