# API y contratos en tiempo real

Base: **`/api/v1`**. Todo el cuerpo y todos los eventos se validan con los esquemas Zod de `shared/`, compartidos por backend y frontend.

## Autentificación y convenciones

- La app abre en modo invitado: `POST /auth/guest` crea una cookie opaca `httpOnly` de 7 días. Registrarse o entrar convierte esa sesión en usuario y transfiere sus conversaciones y mundos (`claimGuest`).
- Las mutaciones HTTP requieren la cabecera `x-csrf-token` con el valor de la cookie legible `junxef_csrf` (doble envío). El cliente la añade automáticamente.
- Las cookies de sesión son `httpOnly`, `SameSite=Lax` y `Secure` en producción. La sesión de usuario tiene TTL deslizante de 30 días.
- Salvo `auth/*` y `health`, todos los endpoints exigen sesión de usuario o invitado y verifican propiedad (`authOwnerId`) sobre conversaciones, mundos, runs y streams.
- Rate limiting: 10 intentos / 15 min en auth, 120 req/min en el resto. Se cuenta por cookie o IP, nunca por un header controlado por el cliente.

## Endpoints HTTP

### Salud y autentificación

| Método | Ruta | Descripción | Respuesta |
|---|---|---|---|
| `GET` | `/health` | Comprobación de vida (público) | 200 |
| `GET` | `/health/metrics` | Contadores agregados operacionales; público y sin contenido de prompts ni datos de sesión (ver más abajo) | 200 |
| `POST` | `/auth/guest` | Crea sesión de invitado | 201 + cookie |
| `POST` | `/auth/register` | Crea cuenta y reclama el trabajo del invitado | 201 |
| `POST` | `/auth/login` | Inicia sesión y reclama el invitado | 200 |
| `POST` | `/auth/logout` | Cierra la sesión | 200 |
| `GET` | `/auth/me` | Usuario actual o estado de invitado | 200 |
| `GET` | `/auth/sessions` | Lista sesiones del usuario | 200 |
| `DELETE` | `/auth/sessions/:id` | Revoca una sesión | 200 |
| `POST` | `/auth/password-reset/request` | Solicita código de 6 dígitos | 200 |
| `POST` | `/auth/password-reset/confirm` | Confirma el código y cambia la contraseña | 200 |

### Conversaciones y agente

| Método | Ruta | Descripción | Respuesta |
|---|---|---|---|
| `POST` | `/conversations` | Crea conversación + mundo | 201 |
| `GET` | `/conversations` | Lista conversaciones del propietario (para el historial) | 200 |
| `GET` | `/conversations/:id` | `{ conversation, world }` | 200 |
| `POST` | `/conversations/:id/messages` | Inicia un run con `{ text, imageDataUrl? }` | **202** `{ runId, streamToken, accepted }` |
| `GET` | `/runs/:runId/events` | Eventos persistidos del run | 200 |
| `POST` | `/runs/:runId/cancel` | Cancela un run propio | 200 `{ runId, cancelled }` |

`POST /conversations/:id/messages` es **asíncrono**: devuelve 202 de inmediato y el trabajo continúa en segundo plano. El `streamToken` es de un solo uso y autoriza la suscripción WebSocket de audio.

### Mundos

| Método | Ruta | Descripción | Respuesta |
|---|---|---|---|
| `POST` | `/worlds` | Crea mundo | 201 |
| `GET` | `/worlds/:id` | Estado actual (revisiones, entidades, cámara, narración) | 200 |
| `POST` | `/worlds/:id/deltas` | Aplica un `WorldDelta` validado | 200 / 400 / 409 |
| `GET` | `/worlds/:id/events?after=` | Eventos desde una revisión | 200 |
| `POST` | `/worlds/:id/rewind` | `{ revision }` → replay del log | 200 |
| `POST` | `/worlds/:id/branch` | `{ name }` → mundo alternativo | 201 |
| `POST` | `/worlds/:id/snapshot` | Sube `{ dataUrl, width, height, revision, runId? }` | 201 |
| `GET` | `/worlds/:id/snapshot` | Última captura del stage | 200 / 404 |

El front no aplica deltas localmente: al recibir `world_delta` por SSE vuelve a pedir `GET /conversations/:id` y solo acepta una revisión ≥ la actual. Así hay una única fuente de verdad y un stream reanudado no puede revertir la escena.

### Catálogo de componentes

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/components?query=&format=concise\|detailed` | Lista los 27 componentes del catálogo |
| `GET` | `/components/:name` | Especificación (parts, props, ejemplo) de uno |
| `POST` | `/components/preview` | Instancia una entidad de vista previa (sin validación estricta de props) |

## Server-Sent Events

`GET /conversations/:id/stream?after=<cursor>` (también respeta `Last-Event-ID`). El backend sondea el stream cada 200 ms y emite eventos con `id`, `type` y `data`. Si la conexión se cae, el cliente reconecta con el último cursor.

| `type` | Contenido | Uso en el front |
|---|---|---|
| `run.started` | `runId`, `conversationId`, `worldId` | Marca el inicio del run |
| `step` | `index`, `mode`, `call`, `result`, `revision` | Registro de la actividad del agente; `timeline.control` actúa sobre el reproductor |
| `world_delta` | Delta atómico con revisión | Dispara la relectura del mundo |
| `text` | `delta` | Texto incremental |
| `narration` | `segment` (texto, `t`, duración, voz), `audioUrl?` | Registra el segmento en el planificador de audio |
| `agent_thought` | `text` | Pensamiento del agente (modo debug) |
| `snapshot.request` | `worldId`, `revision` | El navegador captura el stage y hace `POST /worlds/:id/snapshot` |
| `error` | `code`, `message`, `retryable` | Mensaje de error en la UI |
| `done` | `runId`, `revision` | Lectura final del mundo y reproducción automática de la lección |

Los eventos de runs anteriores se filtran por `runId` para que un stream reanudado no afecte a la lección actual.

## WebSocket de narración

`WS /ws/narration`:

1. El servidor envía `{ type: "welcome" }`.
2. El cliente envía `{ event: "subscribe", data: { token } }` con el `streamToken` del 202.
3. El gateway valida el token en caché, lo **borra** (un solo uso) y registra el socket por `runId`. Errores: `MISSING_TOKEN`, `INVALID_TOKEN`, `EXPIRED_TOKEN`.
4. El servidor emite `audio.start`, `audio.chunk` (base64), `audio.end` (con `wordTimings`) o `audio.error`.

El adaptador por defecto sin `PIPER_MODEL` es `LocalOnlyTts`: no produce chunks y el audio se genera en el navegador con Web Speech. **Con `PIPER_MODEL` configurado**, `PiperTtsAdapter` sintetiza localmente y emite **chunks WAV reales** por `audio.chunk` (además de `wordTimings` si se activa `FORCED_ALIGNMENT=on`). En ningún caso se llama a un proveedor de voz externo.

### Métricas públicas

`GET /health/metrics` es `@Public()` deliberadamente: es una sonda operacional,
no analítica. Devuelve `enabled`, contadores agregados de runs/fallos/llamadas,
tokens y coste estimado, latencia P95 y `lastRunAt`. **No incluye** prompts,
objetivos, argumentos de herramientas, texto del modelo, IDs de sesión/usuario
ni IP. Los datos por conversación/run están en `/conversations/:id/metrics` y
`/runs/:runId/metrics`, que sí exigen sesión y verificación de propiedad.
Con `METRICS_ENABLED=false` la respuesta es un snapshot vacío (`enabled: false`).

## Errores

| Código / estado | Condición |
|---|---|
| `VALIDATION_ERROR` (400) | Zod rechaza el cuerpo o los argumentos de una herramienta |
| `INVALID_ARGUMENTS` (tool) | Args mal formados; el mensaje indica la ruta del campo |
| `UNAUTHORIZED` (401) | Sesión ausente o inválida |
| `FORBIDDEN` (403) | El recurso no pertenece a la sesión |
| `NOT_FOUND` (404) | Conversación, mundo o componente inexistente |
| `SCENE_CONFLICT` (409) | La revisión del delta está desactualizada |
| `UNSAFE_DIRECTIVE` (422) | SVG/URL no permitido por el sandbox |
| `RATE_LIMITED` (429) | Límite de peticiones excedido |
| `LLM_FAILED` / `TTS_FAILED` (502/503) | Degradación: agente mock o voz del navegador |
