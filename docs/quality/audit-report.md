# Auditoría de calidad y seguridad — 2026-11-22

## Resultado

| Comprobación | Estado |
|---|---|
| `pnpm audit --audit-level=moderate` | **0 vulnerabilidades** (antes: 2 critical, 4 high, 20 moderate, 1 low) |
| `pnpm lint` (ESLint + typescript-eslint) | sin errores |
| `pnpm build` | 3 paquetes OK |
| `pnpm typecheck` | 4 tareas OK |
| `pnpm test` | 40 tests (32 back, 6 shared, 2 front) |
| `pnpm test:e2e` | 1 flujo Playwright (landing → registro → lección → logout) |
| Bundle front | 472 KB (151 KB gzip), sin avisos; PixiJS cargado bajo demanda |

## Hallazgos corregidos

1. **Dependencias vulnerables:** nodemailer 7 → 10, Vitest 3 → 4, overrides de `glob`/`minimatch`. Auditoría en 0.
2. **Rate limit falsificable:** se usaba el header `x-session-id`, controlado por el cliente. Ahora usa solo cookie de sesión o IP.
3. **Fuga de memoria en streams:** Redis Streams sin `MAXLEN` y stream en memoria sin límite. Ahora 1000 / 500 entradas.
4. **Cancelación de runs sin autorización:** cualquier usuario podía cancelar el run de otro. Ahora se verifica `run-owner`.
5. **CSP desactivada:** se activa una política restrictiva en producción.
6. **Ruta `/app` protegida con recarga directa:** `ProtectedRoute` no comprobaba la sesión porque `App` no estaba montado. Se movió la comprobación al guardia y se añadió al E2E.
7. **Código OTP generado con `Math.random`:** sustituido por `randomInt` criptográfico.
8. **Código muerto y generador sin `yield`:** corregidos por lint.

## Límites conocidos

- Sin `REDIS_URL`, usuarios y conversaciones viven en memoria (solo desarrollo). En producción, `docker-compose` usa Redis con AOF.
- El modelo `eleven_v4_turbo` se usa por HTTP streaming; si el proveedor exige WebSocket TDD, el circuit breaker conmuta a Cartesia.
- El TTS local (Kokoro) y el prefetch del modelo en el navegador quedan como mejora futura; Web Speech actúa como puente.
- Las prisas de tiempo real no incluyen aún tests de carga.

## Comandos de verificación

```bash
pnpm lint && pnpm audit --audit-level=moderate && pnpm build \
  && pnpm typecheck && pnpm test && pnpm test:e2e
```

---

# Auditoría de oleada 3 — 2026-11-29

> Esta sección es aditiva: la auditoría del 2026-11-22 se conserva arriba como
> histórico. Algunos «límites conocidos» de esa fecha (TTS externo, Kokoro, sin
> pruebas de carga) ya no describen el estado actual; se corrigen más abajo.

## Alcance

Documentación, licencias, Docker, CSP, scripts de voz/carga y coherencia de
configuración. No se levantaron servidores ni se hicieron despliegues. Conviven
cambios de otros agentes en autenticación, configuración y web research; por eso
se listan las coordinaciones al final.

## Hallazgos P0 (corregidos)

| # | Hallazgo | Corrección | Estado |
|---|---|---|---|
| P0-1 | Licencias: pesos MMS CC BY-NC-4.0 y dataset Piper CC BY 3.0 sin `LICENSE`/`NOTICE` ni advertencia de uso comercial. | `LICENSE` MIT para código + `NOTICE` con atribución y URLs (MMS ONNX, modelo source, Meta MMS, Sharvard/Edimburgo, Piper). README documenta el riesgo legal. | Corregido documentalmente. **Pendiente externo:** licencia comercial de MMS si se activa `FORCED_ALIGNMENT=on` en producción. |
| P0-2 | CSP permitía `'unsafe-inline'` en `script-src`. | Hash SHA-256 del único script inline (tema) en `front/nginx.conf`; sin cambios en `index.html`, sin flash de tema. | Corregido; hash validado contra `front/dist/index.html` tras build. |
| P0-3 | `docker/searxng/settings.yml` fijaba `secret_key` y Compose usaba valor por defecto predecible. | Clave eliminada del YAML; `SEARXNG_SECRET` obligatorio en Compose (`${SEARXNG_SECRET:?...}`) y sobreescrito por SearXNG. | Corregido. |
| P0-4 | `searxng:latest` e imágenes sin fijar; contenedores como root. | Digests fijos para Node, nginx, Postgres, Redis y SearXNG; `USER node` / `USER nginx`; healthchecks en back/front/searxng con `depends_on: service_healthy`. | Corregido. |
| P0-5 | `TRUST_PROXY` ausente en Compose pese a nginx reenviando `X-Forwarded-For`; `COOKIE_SECURE=false` en producción. | `TRUST_PROXY=1` y `COOKIE_SECURE=${COOKIE_SECURE:-true}`; `CORS_ORIGIN` acorde al front. | Corregido. |
| P0-6 | `JINA_READER=on` en Compose añadía una segunda API externa por defecto. | `${JINA_READER:-off}`, coherente con `.env.example` y el código. | Corregido. |

## Hallazgos P1 (corregidos o planificados)

| # | Hallazgo | Corrección | Estado |
|---|---|---|---|
| P1-1 | `GET /health/metrics` público sin explicitar qué expone. | Documentado en el controlador, `doc/api.md` y README: solo agregados, sin prompts/IDs/IP; detalle por run detrás de endpoints autenticados. | Corregido (sin cambios de comportamiento). |
| P1-2 | `scripts/bootstrap-voices.mjs` descargaba sin verificar integridad. | SHA-256 LFS del `.onnx` y SHA-1 git del `.onnx.json` consultados en la API de HuggingFace, verificados antes de escribir; `VOICE_SHA256` como override; aviso explícito si el proveedor no publica checksum. | Corregido y probado con la voz por defecto. Limitación documentada: checksum ≠ autenticidad. |
| P1-3 | Sin prueba de carga automatizable. | `scripts/load-test.mjs` (solo `fetch` + concurrencia) mide 202, primer SSE y `done` con N usuarios; salida JSON sin contenido. | Herramienta lista; **resultados/SLO pendientes** (no se levantó servidor). |
| P1-4 | Sin plan de producción. | `docs/quality/production-readiness.md`: migraciones, backups, logging/tracing/errores, feature flags y carga. | Plan creado; ejecución pendiente. |
| P1-5 | Contradicciones de documentación: 33 vs 37 herramientas, «3 reintentos por modelo», «siempre SVG», «nunca hay chunks de audio», «OpenRouter es la única API externa» sin matizar Jina/Exa, `SESSION_TTL_SECONDS=86400` y CSP con `unsafe-inline`. | Unificado en README, `doc/*` y `docs/decisions/*`: 37 herramientas; 3 intentos (2 reintentos); Pixi activo por `world.renderer`; Piper emite chunks reales con `PIPER_MODEL`; OpenRouter = único proveedor de IA por API, SearXNG self-hosted, Jina/Exa opt-in (Exa no cableado hoy). | Corregido. |

## Verificación ejecutada en esta oleada

- `docker compose config --quiet` (con `SEARXNG_SECRET` de prueba): OK; `docker build --check` de ambos Dockerfiles: sin avisos.
- `node --check scripts/bootstrap-voices.mjs` y `node --check scripts/load-test.mjs`: OK.
- `pnpm voices` contra HuggingFace: SHA-256 del modelo
  `234dc4cf…8c528a54` y SHA-1 del config `2ed30220…c867` verificados; segunda
  ejecución idempotente.
- `scripts/load-test.mjs` contra puerto cerrado: falla controlada con JSON de
  errores y `exit=1` (no se levantó ningún servidor).
- `pnpm --filter @junxef/front build`: OK (avisos de chunks >500 kB, ajenos a esta oleada). El hash del script de tema coincide en `front/index.html` y `front/dist/index.html`, así que el E2E y el tema persistente no se rompen.
- `nginx -t` con la configuración nueva (usando `--add-host back:127.0.0.1` para simular la red de Compose): **syntax is ok / test is successful**. Sin ese alias, fuera de Compose falla solo al resolver el upstream `back`, comportamiento esperado.
- `pnpm --filter @junxef/back typecheck`: fallo **preexistente y ajeno** en `back/src/domain/llm-port.ts:50` (`TS4114`, falta `override` en `name`). Los archivos de health modificados no introducen errores nuevos; coordinating con el agente de dominio.

## Coordinación pendiente con otros agentes

- **Auth:** `TRUST_PROXY` pasa a ser configurable (default `false`); Compose lo
  fija a `1`. La frase de `doc/arquitectura.md` ya refleja el cambio.
- **Web research:** `JINA_READER` default `off` en `.env.example` y Compose;
  documentado como opt-in en README y ADR-010.
- **Configuración:** `COOKIE_SECURE`, `CORS_ORIGIN`, `RESET_SECRET` y
  `SEARXNG_SECRET` se pasan por Compose; si se renombran variables, actualizar
  `docker-compose.yml` y la tabla de `doc/desarrollo.md`.
- **Legal:** antes de cualquier uso comercial con MMS activo, obtener licencia
  o desactivar el alineador; verificar la MODEL_CARD de cualquier voz nueva.
