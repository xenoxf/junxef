# ADR-010: Poderes enchufables y Foundry de desarrollo

- **Contexto:** el agente de la app solo conocía los pesos del modelo y el estado del mundo: no podía investigar datos recientes ni graficar funciones. Además, el desarrollo del producto era secuencial y sin aislamiento entre tareas. ADR-009 ("OpenRouter como única API externa") queda **supersedido** por esta decisión.
- **Decisión:**
  - Un **manifiesto de capacidad** (`skill`, `mcp`, `tool`, `model`, `memory`) declara id, kind, `plane` (`app-agent`, `dev-agent` o `both`), permisos y fuente. Un mismo poder se registra una vez y se consume en ambos planos.
  - Investigación web: **SearXNG self-hosted** como proveedor principal (JSON habilitado), **Exa keyless** como respaldo, **Jina Reader** para URL→Markdown con `X-Robots-Txt`; guardia SSRF estricta y cache en Redis. El contenido leído se trata como dato no confiable y se cita en la narración.
  - Matemáticas: `mathjs` con whitelist (nunca `eval`) + `math.plot` → componente `functionPlot` con ejes, ticks y curva animable.
  - Voz: **Piper** en servidor (PCM s16le por el WS existente) y **Piper WASM** en navegador como modo offline; Web Speech queda como último fallback. Las voces se descargan de `rhasspy/piper-voices` y no se versionan en git.
  - Desarrollo: paquete `tools/foundry` usa `opencode run` con sesiones, agentes y worktrees nativos; añade grafo DAG, propiedad exclusiva por tarea, handoffs tipados y gates por riesgo. CLI con dry-run por defecto.
- **Consecuencias:** OpenRouter deja de ser la única API externa; hay que documentar la instancia SearXNG y vigilar licencias (Crawl4AI con atribución, Firecrawl AGPL). El bundle inicial no paga Piper WASM porque se importa de forma dinámica. Los tests de SSRF, plot y Piper pasan en CI.
