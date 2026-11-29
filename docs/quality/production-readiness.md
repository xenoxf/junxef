# Plan de preparación de producción

Estado: **plan propuesto; varios ítems siguen pendientes**. Fecha: 2026-11-29.
Se enmarca en la auditoría de la oleada 3 ([audit-report.md](audit-report.md)).
Principio rector: **sin analítica ni logs de contenido**. La observabilidad es
operacional (contadores, latencias, errores), nunca de comportamiento del alumno.

## 1. Migraciones versionadas (pendiente)

Hoy el adaptador Postgres crea las tablas con `CREATE TABLE IF NOT EXISTS` en
tiempo de arranque (`back/src/infrastructure/postgres/*-store.ts`). Eso funciona
para un despliegue pequeño, pero no permite evolucionar el esquema con seguridad.

Plan:

1. Congelar el DDL actual como migración base `0001_initial` (tablas `worlds`,
   `world_events`, `conversations`, `messages` y sus índices).
2. Añadir una herramienta de migraciones versionadas (p. ej. `node-pg-migrate` o
   `drizzle-kit`) con directorio `back/migrations/`, cada migrate reversible y
   revisado en PR.
3. Ejecutar migraciones **antes** de arrancar la nueva versión de la app, como
   paso explícito del pipeline (no en el `main.ts`). Publicar la versión de
   esquema aplicada en `/health`.
4. Usar patrones *expand/contract* (añadir columna → desplegar código → quitar
   columna) para que rollback no rompa la versión anterior.
5. Probar migración + rollback contra una copia de producción en CI.

**Estado:** pendiente de implementar; contractor: equipo de backend.

## 2. Backups y recuperación (pendiente)

- Postgres: `pg_dump` diario cifrado a almacenamiento de objetos con retención
  30 días (diarios) + 12 semanales; verificar checksum del dump.
- Redis: AOF ya activo en Docker; añadir snapshots RDB y política de
  restauración. Los streams/eventos se reconstruyen desde Postgres cuando sea
  posible.
- Los volúmenes `piper-voices` y `mms-cache` son **reconstruibles** (se descargan
  con `pnpm voices` / caché MMS); no requieren backup, pero sí verificación de
  checksum y documentación de versión.
- Ensayar la restauración completa al menos una vez por trimestre y medir RTO/RPO
  objetivo: RPO ≤ 24 h, RTO ≤ 2 h para la primera versión.

**Estado:** configuración de Compose lista (AOF y volúmenes); backup automatizado
y ensayos pendientes.

## 3. Logging, tracing y error tracking (pendiente)

- **Logging:** sustituir `console.error` por logger estructurado JSON con
  `requestId`, `runId`, nivel y duración. **Nunca** prompts, argumentos de tools,
  texto del modelo ni tokens de sesión. `GET /health/metrics` sigue siendo el
  único endpoint público de observabilidad y es solo agregado.
- **Tracing:** OpenTelemetry con spans para `agent.run`, `llm.call`,
  `tool.execute`, `tts.synthesize`, `sse.stream`; propagar `traceparent` desde
  nginx. Muestreo bajo (p. ej. 5 %) y sin atributos de contenido.
- **Error tracking:** Sentry (o equivalente self-hosted) con *scrubbing* de
  cabeceras, cookies y cuerpos; alertas por tasa de error y por `LLM_FAILED`.
- **Dashboards:** tasa de fallos, P95 de `POST /messages`, P95 de primer evento
  SSE, P95 de `done`, tokens/coste estimado, salud de Redis/Postgres/SearXNG.
  Sin panel de adopción de usuarios: eso sería analítica y está fuera de alcance.

**Estado:** pendiente. Base existente: `MetricsService` en memoria y
`/health` + `/health/metrics`.

## 4. Feature flags (pendiente)

- Flags de configuración por entorno, tipados y con valor por defecto seguro:
  `JINA_READER=off`, `FORCED_ALIGNMENT=off`, `PIPER_MODEL=` ( voz local ),
  `scene.renderer` (SVG por defecto, Pixi opt-in), `METRICS_ENABLED=true`.
- Deben poder conmutarse **sin desplegar código** (variables de entorno en la
  primera iteración; store remoto más adelante). Ningún flag puede desactivar
  autenticación, CSRF, validación Zod ni el guardia SSRF.
- Registrar en el log de despliegue qué flags estaban activos, sin incluir
  secretos.
- Matar un feature problemático ("kill switch") debe ser una acción de minutos:
  Jina, MMS y Pixi ya son conmutables por entorno/widget.

**Estado:** los flags existen como variables de entorno; falta capa tipada,
auditoría de cambios y banderas graduales por porcentaje.

## 5. Pruebas de carga (herramienta lista, resultados pendientes)

- Herramienta: `node scripts/load-test.mjs` (sin dependencias, `fetch` +
  concurrencia). Crea N invitados, mide 202 del `POST /messages`, primer evento
  SSE y `done`; imprime p50/p95/max y fallos, sin contenido.
- Escenarios a ejecutar en staging antes del lanzamiento: 10 usuarios 5 min,
  50 usuarios 10 min, pico de 100 usuarios 2 min, y un caso con SearXNG caído.
- Objetivos a validar (de la spec, **aún no verificados en carga real**): primer
  cambio visible P95 < 1,5 s, desfase SSE < 400 ms, step→delta P95 < 150 ms.
- Cuidado: el rate limit es por IP (120 req/min); ejecutar en instancia dedicada
  o relajarlo temporalmente para medir latencia pura. Los resultados 429 son
  parte del Informe, no un fallo del script.

**Estado:** script implementado y comprobado sintácticamente; **sin ejecución
contra servidor** en esta oleada (no se levantaron servidores). Pendiente:
ejecutar, fijar SLO y añadir gate nocturno.

## 6. Seguridad y despliegue (comprobado en esta oleada)

- Imágenes fijadas por digest; sin `:latest`; back y front como usuario no root.
- Healthchecks encadenados con `depends_on: condition: service_healthy`.
- `SEARXNG_SECRET` obligatorio en `.env` (nunca en git); `COOKIE_SECURE=true` y
  `TRUST_PROXY=1` en Docker.
- CSP sin `'unsafe-inline'` en `script-src`: hash del script de tema.
- Ver `LICENSE` y `NOTICE`: MMS es CC BY-NC 4.0 (uso comercial requiere
  licencia) y el dataset Sharvard de Piper es CC BY 3.0 (atribución).
