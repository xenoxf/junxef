import type { Plugin } from "vite";

export function siteOrigin(siteUrl: string | undefined): string {
  const value = (siteUrl ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(value) ? value : "";
}

export function applySeoMetadata(html: string, origin: string): string {
  if (!origin) {
    return html
      .replace(/^\s*<link rel="canonical"[^>]*>\r?\n/m, "")
      .replace(/^\s*<meta property="og:url"[^>]*>\r?\n/m, "");
  }
  return html.replaceAll("__SITE_URL__", origin);
}

export function seoPlugin(siteUrl: string | undefined): Plugin {
  const origin = siteOrigin(siteUrl);

  return {
    name: "junxef-seo",
    transformIndexHtml: (html) => applySeoMetadata(html, origin),
    generateBundle() {
      const robots = [
        "User-agent: *",
        "Allow: /",
        "Disallow: /api/",
        "Disallow: /ws/",
        ...(origin ? [`Sitemap: ${origin}/sitemap.xml`] : []),
        "",
      ].join("\n");
      this.emitFile({ type: "asset", fileName: "robots.txt", source: robots });

      if (!origin) return;
      const lastmod = new Date().toISOString().slice(0, 10);
      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          "  <url>",
          `    <loc>${origin}/</loc>`,
          `    <lastmod>${lastmod}</lastmod>`,
          "    <changefreq>weekly</changefreq>",
          "    <priority>1.0</priority>",
          "  </url>",
          "</urlset>",
          "",
        ].join("\n"),
      });
    },
  };
}
