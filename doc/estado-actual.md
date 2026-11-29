# Estado actual del proyecto (v1 de mercado)

> Inventario del estado en `main` tras las entregas de los días 28–29 de noviembre de 2026.

## Lo que funciona de extremo a extremo

| Área | Estado | Notas |
|---|---|---|
| Entrada al producto | ✅ | App-first en `/`, sesión de invitado, sin *landing* ni registro obligatorio. |
| Cuentas y sesiones | ✅ | `scrypt`, cookies opacas `httpOnly`, CSRF, rate limit, recuperación por correo, revocación. |
| Sesiones estilo ChatGPT | ✅ | Persistencia SQL opcional, título automático, renombrar, buscar, archivar y borrar. `claimGuest` transfiere el trabajo del invitado. |
| Chat → lección | ✅ | `POST /messages` devuelve 202 y el run continúa en segundo plano; eventos por SSE. |
| Agente con herramientas | ✅ | 5 modos y 37 herramientas Zod; tool-calling real vía OpenRouter `:free` con 3 intentos por modelo (2 reintentos), hasta 3 modelos. |
| Poderes del agente | ✅ | `web.search`/`web.open` (SearXNG self-hosted; Jina opt-in `off`, SSRF guard, citas), `math.plot` + `functionPlot`, KaTeX, `scene.renderer`/`scene.background`. |
| Mundo persistente | ✅ | Event-sourced, revisiones atómicas, `rewind`, `branch`, snapshots y sanitización. |
| Auto-observación | ✅ | `world.screenshot` → captura del navegador → `SnapshotCoordinator` con timeout y fallback. |
| Render de escena | ✅ | Stage SVG/GSAP y **PixiJS activo por `world.renderer`** con fallback. Capas, keyframes, cámara y anotaciones. |
| Interacción con la escena | ✅ | Seleccionar, arrastrar entidades, pan/zoom y "explicar este elemento" (vuelve al agente). |
| Voz | ✅ | Piper en servidor (PCM s16le por WS) y Piper WASM offline; Web Speech como fallback. Karaoke con MMS CTC Viterbi (`FORCED_ALIGNMENT=on`) o `onboundary`. |
| Repetibilidad | ✅ | "Repetir desde aquí", velocidad, scrub, transcripción, resaltado palabra por palabra. |
| Tema y accesibilidad | ✅ | Claro/oscuro, skip link, foco, `aria-live`, `aria-valuetext`, `prefers-reduced-motion`. |
| Seguridad | ✅ | Helmet, CSP, sanitización SVG, propiedad verificada en HTTP/SSE/WS, token de audio efímero. |
| Observabilidad | ✅ | Métricas agregadas (runs, fallos, latencia P95, tokens/coste estimado) sin contenido de prompts. |
| Pruebas y CI | ✅ | Vitest (unit + eval), Playwright E2E, `pnpm test:eval` con rúbrica, `pnpm test:llm`, `pnpm verify`. |

## Arranque de producción local

```bash
# .env debe contener SEARXNG_SECRET real (openssl rand -hex 32)
docker compose up --build     # back, front, Postgres, Redis, SearXNG
pnpm verify                   # todos los gates antes de publicar
```

Las imágenes están fijadas por digest, back y front corren como usuarios no
root y hay healthchecks encadenados (`depends_on: service_healthy`). nginx sirve
en 8080 y `script-src` usa un hash en lugar de `'unsafe-inline'`.

Sin claves funciona con el agente mock y Web Speech. Para voz local: `pnpm voices` y `PIPER_MODEL=...`.

## Límites y decisiones a vigilar

- **Modelos gratuitos.** Agotada la cuota `:free`, el error se reporta; `scripts/fake-openrouter.mjs` permite ejercitar el ciclo sin consumirla.
- **MMS forced alignment.** Los pesos son CC-BY-NC-4.0; revisar licencia antes de uso comercial. Desactivado por defecto. Atribución y URLs en [NOTICE](../NOTICE).
- **Voces Piper.** El dataset de `es_ES-sharvard-medium` es CC BY 3.0 (atribución obligatoria); otras voces pueden tener licencias distintas. `pnpm voices` verifica el SHA-256 publicado por HuggingFace cuando está disponible.
- **Voz Piper.** El binario y el `.onnx` no se versionan; la imagen Docker usa Web Speech hasta que se monta una voz (volumen `piper-voices`).
- **Persistencia.** Redis en memoria es apto solo para desarrollo; en Docker hay Redis con AOF y Postgres con volumen.
- **CSP.** Las imágenes remotas quedan bloqueadas en producción (`img-src 'self' data: blob:`); usar URLs relativas o `data:`.
- **Coste real.** Los modelos free tienen coste 0; `COST_PER_MILLION_TOKENS` permite estimar coste si se cambia de proveedor.
- **Mercado.** La UI y el eval están listos para una primera versión; hay herramienta de prueba de carga (`scripts/load-test.mjs`) pero aún no hay resultados/objetivos validados ni panel de analítica externo para medir adopción. Ver [plan de producción](../docs/quality/production-readiness.md).
