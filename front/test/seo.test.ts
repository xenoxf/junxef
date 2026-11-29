import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { applySeoMetadata, siteOrigin } from "../vite.seo";

const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");

describe("metadatos SEO del documento", () => {
  it("declara idioma, título, descripción y robots", () => {
    expect(html).toContain('<html lang="es">');
    expect(html).toContain("<title>junxef — aprende viendo</title>");
    expect(html).toMatch(/<meta name="description" content="[^"]{40,}" \/>/);
    expect(html).toContain('name="robots" content="index, follow');
  });

  it("incluye Open Graph y Twitter Card", () => {
    for (const tag of [
      'property="og:type"',
      'property="og:title"',
      'property="og:description"',
      'name="twitter:card"',
    ]) {
      expect(html).toContain(tag);
    }
  });

  it("publica datos estructurados WebApplication válidos", () => {
    const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();
    const data: Record<string, unknown> = JSON.parse(match?.[1] ?? "");
    expect(data["@type"]).toBe("WebApplication");
    expect(data["inLanguage"]).toBe("es");
    expect(data["isAccessibleForFree"]).toBe(true);
  });
});

describe("URL pública configurable", () => {
  it("normaliza el origen y descarta valores relativos", () => {
    expect(siteOrigin("https://junxef.app/")).toBe("https://junxef.app");
    expect(siteOrigin("/junxef")).toBe("");
  });

  it("rellena canonical y og:url cuando hay dominio", () => {
    const out = applySeoMetadata(html, "https://junxef.app");
    expect(out).toContain('<link rel="canonical" href="https://junxef.app/" />');
    expect(out).toContain('<meta property="og:url" content="https://junxef.app/" />');
    expect(out).not.toContain("__SITE_URL__");
  });

  it("omite las etiquetas de URL si no hay dominio", () => {
    const out = applySeoMetadata(html, "");
    expect(out).not.toContain("__SITE_URL__");
    expect(out).not.toContain('<link rel="canonical"');
    expect(out).not.toContain('property="og:url"');
  });
});
