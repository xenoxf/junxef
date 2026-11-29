# Tech Spec: Agentic Learning App (junxef)

## Contexto

El producto es un profesor visual con agente. Un usuario pide «aprender a regatear como Messi» o «entender el entrelazamiento cuántico» y el sistema **crea y manipula una escena animada** mientras una voz narra. No hay videos pregrabados ni flujos por dominio: el agente decide qué enseñar y cómo dibujarlo usando herramientas generales sobre un mundo persistente.

## System Context

```
[Navegador React] ──REST──> [NestJS /back] ──SQL──> [PostgreSQL] (opcional)
        │                        │
        │<─── SSE (control) ─────┤
        │<─── WS (audio) ────────┤
        │                        ├──> [OpenRouter] (LLM)
        │                        ├──> [SearXNG] + [Jina Reader] (investigación web)
        │                        ├──> [Piper] local / WASM (TTS)
        │                        └──> [Redis] (caché, streams, eventos)
```

## Módulos y contrato compartido

`/shared` exporta con Zod: `World`, `WorldDelta`, `Entity`, `ComponentSpec`, `ToolCall/ToolResult`, `RealtimeEvent`, `AudioEvent`, `AnonymousSession`. Ambos lados validan el mismo contrato.

### World Runtime

Event-sourced. `revision` monotónica; cada `WorldDelta` se aplica de forma atómica. Operaciones: `entity.create/update/delete/reparent/animate`, `camera.set`, `timeline.control`, `annotate.arrow`, `narrate.add`, `layer.add`, `component.bind`, `scene.background/renderer`. `rewind(revision)` y `branch(name)` desde el log de eventos.

### Component Registry

27 componentes con `parts`, props y ejemplo canónico: primitivas (`rect`, `ellipse`, `line`, `polyline`, `path`, `arrow`, `text`, …) y semánticos (`speechBubble`, `calloutLabel`, `dimensionLine`, `stepCard`, `equationCard`, `functionPlot`, `comparisonSplit`, `orbitRing`, `wavefront`, `fieldGrid`, `progressTrack`, …). Tokens de diseño compartidos. `component.bind` mantiene flechas y globos adheridos a entidades animadas; el front debe consumir `world.bindings`.

### Herramientas y modos

37 herramientas tipadas, agrupadas por namespaces (`world.*`, `entity.*`, `component.*`, `annotate.*`, `narrate.*`, `web.*`, `math.*`, `plan.*`, `memory.*`, `step.*`). Modos: `planning`, `storyboard`, `building`, `narrating`, `reviewing`. Cada modo expone un subconjunto (progressive disclosure). Todas las llamadas se validan con Zod antes de ejecutarse. `web.search`/`web.open` consultan SearXNG y Jina Reader con guardia SSRF y citan fuentes; `math.plot` muestrea expresiones con `mathjs` (sin `eval`) y crea un `functionPlot` con ejes y ticks.

## API Contracts

Base: `/api/v1`. La app es app-first: se abre en modo invitado con cookie `junxef_guest`. Auth: sesión de usuario en cookie `httpOnly` con CSRF por doble envío. Rutas públicas: `/auth/*` y health; el resto exige sesión de usuario o invitado. Al crear cuenta, `claimGuest` transfiere conversaciones y mundos del invitado.

| Método | Ruta | Descripción | Éxito |
|---|---|---|---|
| POST | `/sessions` | Crea sesión anónima con TTL | 201 |
| GET | `/sessions/:id` | Consulta sesión | 200 |
| POST | `/conversations` | Crea conversación + mundo | 201 |
| GET | `/conversations/:id` | Conversación + mundo | 200 |
| POST | `/conversations/:id/messages` | Inicia run del agente | **202** `{runId, accepted}` |
| GET | `/conversations/:id/stream` | SSE reanudable (`Last-Event-ID`) | 200 stream |
| GET | `/runs/:runId/events` | Eventos persistidos del run | 200 |
| POST | `/runs/:runId/cancel` | Cancela el run | 200 |
| POST | `/worlds` | Crea mundo | 201 |
| GET | `/worlds/:id` | Estado del mundo | 200 |
| POST | `/worlds/:id/deltas` | Aplica delta atómico | 200 / 409 |
| GET | `/worlds/:id/events?after=` | Eventos desde revisión | 200 |
| POST | `/worlds/:id/snapshot` | Sube captura del stage | 201 |
| POST | `/worlds/:id/rewind` | Rewind a revisión | 200 |
| POST | `/worlds/:id/branch` | Rama alternativa | 201 |
| GET | `/components?query=&format=` | Catálogo concise/detailed | 200 |
| GET | `/components/:name` | Especificación de un componente | 200 |

WebSocket `/ws/narration`: mensaje `subscribe {runId}`; eventos `audio.start`, `audio.chunk` (base64), `audio.end` (con word timings), `audio.error`.

## Data Model

| Entidad | Campos clave | Retención |
|---|---|---|
| `UserSession` | id opaco, userId, createdAt, expiresAt, lastSeenAt | 30 días deslizantes |
| `User` | id, email, passwordHash (scrypt), name?, createdAt, emailVerified | persistente |
| `Conversation` | id, sessionId, worldId, createdAt, lastGoal | 24 h |
| `World` | id, revision, viewport, camera, renderer, layers, entities, bindings?, timeline, narration | TTL |
| `WorldEvent` | worldId, revision, delta, source, createdAt | TTL |
| `WorldSnapshot` | worldId, revision, dataUrl, width, height, capturedAt | 1 h |
| `NarrationSegment` | id, text, t, durationMs?, rate?, voice?, wordTimings?, status | en el mundo |
| `AgentStep` | index, mode, thought?, call, result, revision, createdAt | en caché del run |

Sin tablas con PII. PostgreSQL es opcional; el modo por defecto usa caché en memoria/Redis.

## Error Handling

| Código | Condición |
|---|---|
| `VALIDATION_ERROR` (400) | Zod rechaza el body o los args de una herramienta |
| `INVALID_ARGUMENTS` (tool) | Argumentos mal formados; mensaje con ruta del campo |
| `UNAUTHORIZED` (401) | Sesión ausente/inválida |
| `NOT_FOUND` (404) | Mundo, conversación o componente inexistente |
| `SCENE_CONFLICT` (409) | Revisión del delta desactualizada |
| `UNSAFE_DIRECTIVE` (422) | SVG/URL no permitida por el sandbox |
| `RATE_LIMITED` (429) | >120 req/min por sesión |
| `LLM_FAILED` / `TTS_FAILED` (502/503) | Degradación: agente mock o voz del navegador |

## Performance Targets

| Métrica | Objetivo |
|---|---|
| Primer `world_delta` tras enviar goal | P95 < 1.5 s |
| Primer chunk de audio (con TTS cloud) | P95 < 800 ms |
| Step del agente → delta aplicado | P95 < 150 ms |
| FPS del stage | 60 con <1% frames perdidos |
| Eventos SSE entregados | < 400 ms de desfase |
| Coste narración | ~$0.04 por lección de 1.000 caracteres |

## Testing Plan

| Capa | Alcance | Framework |
|---|---|---|
| Unit | DSL, reducer, sanitización, registry de componentes, herramientas, TTS | Vitest |
| Agente (eval) | 6 casos golden multi-dominio, tool correctness, sin tool errors, invariantes del mundo | Vitest + dataset `back/eval/golden.ts` |
| Integración | HTTP + SSE + WS con servidor NestJS local | smoke scripts |
| E2E | flujo chat → escena → voz (pendiente de Playwright) | Playwright |
| CI | build + typecheck + test en cada push a main | GitHub Actions |

## Seguridad y Observabilidad

- Contraseñas con scrypt, sesiones opacas en cookies httpOnly/Secure, CSRF, rate limiting (10/15 min en auth), helmet y propiedad verificada en conversaciones, mundos y streams.
- SVG arbitrario sanitizado con allowlist (`sanitize-html`), sin `IN_PLACE`, sin `href` ni `on*`; URLs restringidas a https/data:image/rutas locales.
- Llaves solo en servidor; errores con mensajes accionables para el agente; sin logs de contenido de prompts.

## Migration / Rollback

No hay schema SQL obligatorio: el estado vive en caché con TTL, por lo que un rollback es cambiar la versión del código y recrear sesiones. Si se activa PostgreSQL, se usarán migraciones expand-contract con rollback explícito antes de habilitarlo.

## Alternativas consideradas

- **tldraw SDK** como canvas → se descartó por su editor propio y falta de timeline (ADR-001).
- **Fish Audio** → descartado por requerimiento explícito.
- **Web Speech como único TTS** → insuficiente para streaming real (ADR-002).
- **Video pre-renderizado** → no manipulable por el agente.
- **Lógica por dominio** → rechazada; el conocimiento vive en el modelo y el catálogo (ADR-005).
