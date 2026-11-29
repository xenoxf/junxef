# Arquitectura

## Visión general

```
                       ┌───────────────────────────────────────┐
                       │            Navegador (React)          │
                       │  Zustand · Stage SVG/GSAP · Web Speech│
                       └───┬──────────┬──────────────┬─────────┘
                    REST   │   SSE    │   WS         │ captura PNG
                           │          │              │
┌──────────────────────────▼──────────▼──────────────▼─────────────────────┐
│                        NestJS  (/api/v1)                                 │
│  Guards globales: RateLimit → CSRF → Auth                                │
│  ┌─────────┐ ┌──────────┐ ┌────────┐ ┌──────────┐ ┌──────────────────┐  │
│  │  Auth   │ │  Agent   │ │ Tools  │ │  World   │ │ Realtime/Narration│  │
│  │ scrypt  │ │  Runner  │ │ 37     │ │ Runtime  │ │ SSE + WS bus      │  │
│  │ sesiones│ │ 5 modos  │ │tools   │ │ event-   │ │ token efímero     │  │
│  └────┬────┘ └────┬─────┘ └───┬────┘ │ sourced  │ └────────┬─────────┘  │
│       │           │           │      └────┬─────┘          │            │
│       │      ┌────▼────┐      │           │          ┌─────▼─────┐      │
│       │      │ LlmPort │◄─────┘           │          │  TtsPort  │      │
│       │      └────┬────┘                  │          │ LocalOnly │      │
│  ┌────▼────┐      │                 ┌─────▼─────┐    └───────────┘      │
│  │ CachePort│     │                 │ EventStream│                      │
│  └────┬────┘      │                 └─────┬─────┘                      │
└───────┼───────────┼───────────────────────┼──────────────────────────────┘
        │           │                       │
   Redis/memoria  OpenRouter          Redis/memoria
   (o Postgres)   (solo :free)         (streams SSE)
```

`/shared` es un paquete TypeScript con esquemas **Zod** (.strict()) importado por ambos lados: `World`, `WorldDelta`, `Entity`, `ToolCall/Result`, `RealtimeEvent`, `AudioEvent` y el catálogo de componentes. Un mismo contrato valida al agente, al backend y al renderer.

## Capas del backend (hexágono)

| Capa | Contenido |
|---|---|
| **Dominio** | Puertos `LLM_PORT`, `TTS_PORT`, `CACHE_PORT`, `STREAM_PORT`, `DATABASE_PORT`. El dominio no conoce NestJS, Redis ni OpenRouter. |
| **Infraestructura** | Adaptadores intercambiables: `OpenRouterAdapter` / `MockLlmAdapter`, `RedisCache` / `InMemoryCache`, `RedisEventStream` / `InMemoryEventStream`, `PostgresDatabase` / `InMemoryDatabase`, `LocalOnlyTts` / `PiperTtsAdapter` (y `mms-forced-align` opcional). La elección depende de configuración (presencia de URL, API key o `PIPER_MODEL`). |
| **Módulos funcionales** | `agent`, `tools`, `world`, `components`, `narration`, `realtime`, `auth`, `security`, `health`. |
| **Transporte** | Controladores HTTP, `@Sse`, `@WebSocketGateway`, guards globales. |

`main.ts` configura cuerpo JSON de hasta 12 MB (capturas PNG en data-URL), `helmet` con CSP en producción, `cookieParser`, adaptador WS, prefijo `/api/v1` y CORS con credenciales. `trust proxy` es configurable con `TRUST_PROXY` (default `false`, para no creer `X-Forwarded-For` de clientes); Docker lo pone a `1` porque el back va detrás de nginx. Solo en ese caso se toma la IP real del proxy.

## Flujo de una lección

1. **Entrada.** Al cargar `/`, el front llama a `GET /auth/me`; si no hay sesión, crea invitado con `POST /auth/guest`. Estado en Zustand.
2. **Envío.** `POST /conversations/:id/messages {text}` → **202** `{runId, streamToken, accepted}`. El run continúa en segundo plano; el front abre SSE y WS en paralelo.
3. **Bucle.** `AgentRunner` recorre fases (`planning → storyboard → building → narrating → reviewing`) con presupuesto por fase (3/4/10/5/6 turnos) y un tope global de 28 pasos. Cada fase ve solo un subconjunto de las 37 herramientas.
4. **Herramientas.** Se validan con Zod y acumulan operaciones (`WorldOp[]`) en un contexto; **no mutan el mundo directamente**. `narrate.say` registra segmentos; `world.screenshot` pide una captura al navegador.
5. **Commit.** `buildDelta()` produce un `WorldDelta` con `revision + 1`; `WorldRuntime.apply()` valida, sanea, reduce y persiste de forma atómica (reintenta conflictos hasta 6 veces). Se publica `world_delta` y un evento `step` por herramienta.
6. **Render.** El front recibe el evento, vuelve a pedir `GET /conversations/:id`, y si la revisión es ≥ la actual reconstruye el stage; la timeline maestra se *seekea* con `PlaybackClock`.
7. **Narración.** Cada segmento dispara síntesis. Sin `PIPER_MODEL`, `LocalOnlyTts` no emite chunks y el `AudioScheduler` usa Web Speech sincronizado con el reloj de la lección; con Piper configurado hay chunks WAV reales por WS y, si se activa MMS, `wordTimings` para karaoke palabra por palabra.
8. **Cierre.** `done` → el front hace una lectura final del mundo, vuelve al inicio y reproduce la lección automáticamente.

## El bucle del agente

**Modos y presupuesto.** Cada modo inyecta reglas de sistema distintas: alinear el `t` de la narración con `startMs` de animaciones y `atMs` de cámara, no duplicar ids, frases ≤220 caracteres, verificar con `world.screenshot`, cerrar con `step.done`. El prompt incluye un resumen del mundo (hasta 50 entidades), el plan guardado en caché y los turnos restantes. Si el modelo no llama herramientas, se avanza tras 1 turno vacío en las fases de planeamiento y tras 2 en el resto.

**Registro de herramientas.** `ToolRegistry.definitionsForMode()` genera definiciones OpenAI-compatible con `z.toJSONSchema()`. `execute()` acepta nombres con punto o con guion bajo, comprueba que la herramienta esté disponible en el modo y valida argumentos. Errores tipados: `UNKNOWN_TOOL`, `TOOL_NOT_AVAILABLE`, `INVALID_ARGUMENTS`, `EXECUTION_FAILED`.

**Coste y fiabilidad.**

- Un único proveedor de IA por API, OpenRouter, con whitelist estricta: solo `openrouter/free` o ids que terminen en `:free`; se rechaza antes de hacer HTTP. SearXNG es self-hosted; Jina/Exa son opt-in y no se usan por defecto.
- Candidatos = modelo principal + hasta 2 fallbacks; **3 intentos por modelo (2 reintentos)** con backoff exponencial y jitter (408/429/5xx reintentables; 401/403 abortan; timeout de 90 s). Máximo 9 llamadas.
- Los nombres con punto se sanitizan (`plan.write` → `plan_write`) al enviar y se remapean al volver, porque varios proveedores gratuitos rechazan puntos.
- `compactMessages()` conserva los últimos 12 mensajes y reduce los resultados de herramientas antiguos a un JSON mínimo, sin tocar los mensajes `assistant` con `tool_calls` (el proveedor exige pareja assistant/tool).
- Historial: últimas 8 entradas cargadas, 24 almacenadas; máximo 3 capturas por run; `maxTokens: 1200` y temperatura 0.4 en planeo/revisión, 0.6 en construcción/narración.
- Las llamadas sin responder al cambiar de fase se rellenan con un tool-result `SKIPPED` para no romper el protocolo.

**Auto-observación.** `snapshot.request` se publica en el stream; el navegador captura el stage a PNG y lo sube; `SnapshotCoordinator.waitFor()` espera hasta 8 s emparejando por `worldId` y revisión. Si no llega, se inyecta al modelo una instrucción para usar `world.describe`. El coordinator guarda capturas anticipadas 30 s para no perderlas.

**Cancelación y fallos.** `run-cancel:<runId>` se comprueba en cada paso; emite `error/RUN_CANCELLED`. Un fallo del LLM emite `error/LLM_FAILED` (reintentable) y no emite `done`. Al terminar, los eventos del run se guardan en caché 3600 s.

Sin API key, `MockLlmAdapter` emite llamadas deterministas por fase (`plan.write`, `narrate.say`, `component.create`, `entity.animate`, `camera.set`, `annotate.highlight`, `world.describe`, `step.done`). Es el modo que usan la mayoría de tests y el E2E.

## World Runtime

Estado autoritativo en `CachePort` con locks por mundo. Claves: `world:<id>` (TTL 30 días), `world-events:<id>`, `world-owner:<id>`, `session-world:<id>`, `snapshot:<id>` (1 h).

- **Commit optimista.** `apply()` exige `revision === current.revision + 1`; si no, responde 409. Serializa con una cola de promesas por mundo.
- **Saneamiento antes de reducir.** Ids duplicados se renombran (`ball → ball_2`) y se remapean sus referencias; se descartan referencias inexistentes con avisos; coordenadas limitadas a ±100.000; `startMs`/`atMs` normalizados; SVG y URLs pasan por allowlist (`sanitize-html`, sin esquemas, sin `foreignObject` ni handlers).
- **Reducer puro.** `reduceWorld()` clona, aplica cada op y revalida. Soporta `entity.create/update/delete/reparent/animate`, `camera.set` (con cues por `atMs`), `timeline.control`, `annotate.arrow`, `narrate.add`, `layer.add`, `component.bind`, `scene.background`, `scene.renderer`. Protege contra ciclos en `reparent`, hace borrado en cascada y recalcula la duración con `worldDurationMs()`.
- **Historia.** `rewind(revision)` replaya eventos `≤ revision` desde un mundo vacío; `branch(name)` clona estado y eventos con nuevo id y owner.
- Eventos SSE y eventos del mundo son cosas distintas: `STREAM_PORT` (Redis Streams con `MAXLEN ~ 1000`, o array en memoria con tope 500) alimenta SSE; el log del mundo es un array en caché.

## Catálogo y DSL compartido

- **27 componentes** (`shared/src/catalog.ts`): primitivas (`rect`, `ellipse`, `line`, `polyline`, `path`, `arrow`, `text`, `image`, `group`, `particle`) y semánticos (`speechBubble`, `calloutLabel`, `dimensionLine`, `vectorArrow`, `badge`, `stepCard`, `equationCard`, `comparisonSplit`, `orbitRing`, `wavefront`, `fieldGrid`, `highlightFrame`, `legend`, `titleCard`, `progressTrack`, `flowConnector`). Cada uno define `parts`, props y un ejemplo canónico.
- **37 herramientas** (`shared/src/tools.ts`) en nueve namespaces: `world.*`, `entity.*`, `component.*`, `annotate.*`, `narrate.*`, `plan.*`, `memory.*`, `step.*`, `timeline.*`. El conjunto visible se reduce por fase para bajar errores y coste.
- Ciertos contratos están disponibles pero no se usan en la UI actual: `world.commit` no está en `MODE_TOOLS` (los commits son automáticos) y `agent_thought` está en el esquema de eventos pero el runner no lo publica.

## Frontend

- **Store (Zustand).** `user`, `guest`, `authChecked`, `conversations`, `conversationId`, `runId`, `world`, `status`, `events`, `caption`, `rate`, `theme`, `error`. `pushEvent` limita el log a 200 entradas; el tema se persiste en `localStorage` y respeta `prefers-color-scheme`.
- **UI.** Una sola vista sin router: sidebar plegable de lecciones, lienzo central con reproductor flotante y un único campo de entrada. Modal de auth con *focus trap*, `aria-modal` y restauración del foco. Diseño con tokens Material 3 claro/oscuro, `prefers-reduced-motion` y skip link.
- **Stage.** Interfaz común `mount/render/clear/play/pause/seek/capture/destroy`. `createStage()` importa PixiJS de forma dinámica y **el renderer es configurable por `world.renderer`** (`scene.renderer` del agente): SVG es el default y Pixi es el adaptado activo cuando se elige, conmutando en caliente. `SvgStage` construye `<g data-entity>` por entidad, aplica transformaciones mediante un proxy, genera timelines GSAP pausadas y las *seekea* desde `PlaybackClock`; también anima el `viewBox` de la cámara. `capture()` rasteriza el SVG a PNG (fallback: data-URL SVG).
- **Reloj.** `PlaybackClock` es un único ticker que acumula `deltaMs * speed` y notifica a animación, cámara y audio. Permite play/pause/seek/rate/loop.
- **Audio.** `AudioScheduler` mantiene un estado por segmento, reconstruye audio MP3 a partir de chunks WS (si los hubiera), elige el segmento activo según el playhead y usa Web Speech como puente (voz `es-ES`, límite de 400 caracteres, fallback tras 900 ms sin chunks). Web Speech no admite *seek*, de ahí la limitación en saltos tardíos.
- **Cliente.** `request()` añade CSRF y credenciales y traduce errores; `subscribeToEvents()` abre `EventSource` con cursor, deduplica por `lastEventId` y descarta tramas malformadas; `NarrationSocket` envía `subscribe {token}` y reconstruye los eventos de audio.

## Seguridad

- **Guards globales en orden:** `RateLimitGuard → CsrfGuard → AuthGuard`. `@Public()` solo en health y auth.
- **Identidad.** Contraseñas `scrypt` con salt aleatorio y `timingSafeEqual` (hash *dummy* en logins fallidos); sesiones opacas de 32 bytes; cookies `junxef_session` / `junxef_guest` / `junxef_csrf`; TTL deslizante de 30 días para usuario y 7 días para invitado; revocación individual.
- **CSRF** de doble envío; **rate limit** por IP (10/15 min en auth, 120/min en el resto), nunca por un header del cliente.
- **Propiedad.** Conversaciones, mundos, runs, SSE y cancelación comparan `authOwnerId`. `claimGuest()` transfiere propiedad al crear cuenta. El WS usa un token de un solo uso ligado al `runId` (TTL 600 s).
- **Perímetro.** CSP en producción sin acceso directo del navegador a dominios de proveedores: `script-src` solo `'self'` más el hash SHA-256 del script de tema (sin `'unsafe-inline'`, que solo queda en `style-src` por los estilos en línea de React). nginx corre como usuario `nginx` en 8080, con `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` y `proxy_buffering off` para SSE. Sin analítica ni logs de contenido en producción. `GET /health/metrics` es público pero solo expone contadores agregados sin contenido ni identificadores de sesión.
- **Recuperación.** Código de 6 dígitos con HMAC, TTL de 10 min y un solo uso; correo por SMTP opcional; `devCode` solo fuera de producción.

## Degradación elegante

| Servicio | Con configuración | Sin configuración |
|---|---|---|
| LLM | OpenRouter, modelos `:free` | `MockLlmAdapter` determinista |
| Caché / streams | Redis (AOF en Docker) | Map/array en memoria |
| Base de datos | PostgreSQL opcional | Adaptador en memoria |
| Voz | Piper en servidor (chunks WAV reales) + opcionalmente MMS para word timings | `LocalOnlyTts` sin chunks y Web Speech en el navegador |

Esto permite desarrollar, hacer CI y ejecutar el E2E sin red, sin keys y sin coste.

## Pruebas

Cuatro capas: unitarias (DSL, reducer, seguridad, registry, tools, auth, store), eval del agente con 6 casos golden multi-dominio, smoke con LLM real (`pnpm test:llm` y `fake-openrouter.mjs` para simular 429 sin consumir cuota) y E2E Playwright con agente mock. CI ejecuta todo en cada push/PR a `main`.
