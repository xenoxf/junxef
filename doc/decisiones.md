# Decisiones de arquitectura (ADR)

Registro de las decisiones que explican **por qué el código es así**. Incluye decisiones que hoy están superadas: se conservan porque muestran el razonamiento y los cambios de rumbo, que también son parte del proyecto.

| # | Decisión | Estado |
|---|---|---|
| ADR-001 | Stage propio copiando patrones de tldraw | Aceptada |
| ADR-002 | TTS con proveedores externos | **Supersedida** por ADR-009 |
| ADR-003 | Sesiones anónimas | **Supersedida** por ADR-007 / ADR-008 |
| ADR-004 | World Runtime event-sourced con revisiones | Aceptada |
| ADR-005 | Component Registry reutilizable | Aceptada |
| ADR-006 | OpenRouter con routing por modo | Aceptada (matizada por ADR-009) |
| ADR-007 | Autentificación con cuentas y sesiones | Aceptada |
| ADR-008 | Entrada app-first en modo invitado | Aceptada |
| ADR-009 | OpenRouter como única API externa, solo modelos gratuitos | **Supersedida** por ADR-010 |
| ADR-010 | Poderes enchufables (web, matemáticas, Piper) y Foundry de desarrollo | Aceptada |
| ADR-011 | Checklist de v1 de mercado (gates, observabilidad, arranque) | Aceptada |

---

## ADR-001 — Stage propio copiando patrones de tldraw

**Contexto.** El «espacio de vida» del agente necesita un canvas manipulable, componentes reutilizables y feedback visual. El *tldraw Agent Starter Kit* resuelve eso, pero su agente corre en el cliente, su estado es propio y no ofrece timeline animable ni sincronía con la voz.

**Decisión.** Construir un Stage propio (SVG + GSAP, con adaptador PixiJS) y adoptar los patrones útiles de tldraw: contexto *blurry / focused / peripheral*, sanitización tipo `AgentHelpers`, modos que acotan qué partes y acciones puede usar el modelo, y acciones tipadas con Zod.

**Consecuencias.** Más código propio, pero control total del World Runtime, del timeline y del transporte. Sin dependencia de licencia de un editor de terceros.

## ADR-002 — TTS con proveedores externos (supersedida)

**Contexto.** Se propuso ElevenLabs y Cartesia como proveedores de voz, con streaming y circuit breaker entre ambos.

**Decisión.** Descartado. El usuario indicó que OpenRouter sería la única API externa del producto.

**Consecuencias.** La síntesis pasó al navegador. Hoy el backend expone `TtsPort` con una implementación `LocalOnlyTts` que no llama a nadie: emite texto y tiempos, y el front genera el audio (Web Speech, con Kokoro como mejora prevista). En `.env.example`, `docker-compose.yml` y `configuration.ts` aún quedan variables históricas de ElevenLabs/Cartesia que ya no se usan: es deuda de configuración pendiente de limpiar.

## ADR-003 — Sesiones anónimas (supersedida)

**Contexto.** Se interpretó erróneamente una instrucción como «modo anónimo» y se implementaron sesiones sin cuentas.

**Decisión.** El usuario aclaró que nunca pidió anonimato permanente. Se eliminó el módulo de sesiones anónimas y se sustituyó por autentificación real de usuario.

**Consecuencias.** El módulo `auth` es la fuente de identidad. La idea de «entrar sin registro» sobrevivió, pero con otro significado: invitado con trabajo reclamable (ADR-008).

## ADR-004 — World Runtime event-sourced con revisiones

**Contexto.** El agente necesita observar y mutar un mundo persistente, corregirse, y responder a peticiones del tipo «¿qué pasaría si…?» o «más lento».

**Decisión.** Cada lote de herramientas se commitea como un `WorldDelta` atómico con `revision` monotónica. Los eventos se guardan en Redis Streams (o en memoria en desarrollo). `rewind` replaya el log y `branch` clona el mundo.

**Consecuencias.** Los deltas con revisión desactualizada se rechazan con conflicto (409). La sanitización de identificadores y coordenadas ocurre **antes** de aplicar nada. Hoy además existe un `SnapshotCoordinator` que conecta el bucle asíncrono del agente con el renderer: cuando el modelo pide `world.screenshot`, el navegador captura el stage y el agente espera la subida (con timeout y fallback a la descripción estructurada).

## ADR-005 — Component Registry reutilizable

**Contexto.** El agente debe reutilizar globos de texto, flechas, líneas y elementos frecuentes en lugar de reinventarlos por dominio.

**Decisión.** Catálogo tipado de **27 componentes** con `parts`, props y un ejemplo canónico. El agente los descubre con `component.list`, los inspecciona con `component.describe` y los instancia con `component.create`. Los tokens de diseño se comparten entre backend y frontend. `component.bind` ata flechas y globos a entidades para que sigan la animación.

**Consecuencias.** El conocimiento visual vive en el catálogo y en el modelo, no en condicionales de dominio. El SVG arbitrario queda detrás de un sandbox con allowlist.

## ADR-006 — OpenRouter con routing por modo

**Contexto.** Se necesita un único proveedor de LLM con tool calling, visión para capturas y coste controlado, sin acoplar el código a un modelo concreto.

**Decisión.** `LlmPort` con un adaptador OpenRouter. Originalmente había routing por modo; tras la restricción del usuario, **todos los modos usan solo modelos gratuitos** (ver ADR-009). Se preserva el mensaje completo del assistant, incluido el razonamiento, en el historial de tool calls, tal como exige OpenRouter.

**Consecuencias.** Cambiar de modelo es una variable de entorno. Sin key se usa un adaptador mock determinista para desarrollo y CI.

## ADR-007 — Autentificación con cuentas y sesiones de usuario

**Contexto.** El producto debe ser seguro y completo: identidad, historial por cuenta, recuperación de acceso y control de sesiones.

**Decisión.**

- Contraseñas hasheadas con `scrypt` + salt aleatorio y comparación en tiempo constante; los logins fallidos usan un hash *dummy* para igualar tiempos.
- Sesiones opacas de 32 bytes en cookie `httpOnly`, `SameSite=Lax` y `Secure` en producción; TTL deslizante de 30 días, revocables individualmente.
- CSRF por doble envío de token (cookie `junxef_csrf` + cabecera `x-csrf-token`).
- Rate limiting: 10 intentos / 15 min en auth y 120 req/min en el resto; el límite usa cookie o IP, nunca un header controlado por el cliente.
- Recuperación con código de 6 dígitos hasheado, TTL de 10 min y un solo uso.
- Propiedad verificada en conversaciones, mundos, snapshots, streams SSE y suscripción WS mediante token efímero.

**Consecuencias.** Cada lección pertenece a un usuario (o a un invitado) y aparece en su historial.

## ADR-008 — Entrada app-first en modo invitado

**Contexto.** El usuario pidió una experiencia tipo ChatGPT: sin *landing*, entrar directamente al producto y dejar el inicio de sesión como algo opcional. No es un sistema anónimo permanente: el trabajo debe poder reclamarse al crear cuenta.

**Decisión.** La app se monta en `/`, crea una sesión de invitado efímera (cookie `httpOnly`, 7 días) y permite usar todas las herramientas. El acceso se abre en un modal dentro del mismo espacio. `claimGuest` transfiere conversaciones y propiedad de los mundos al registrarse o entrar.

**Consecuencias.** El guardián acepta usuario o invitado; las comprobaciones de propiedad usan un `authOwnerId` unificado. La UI se organizó en tres elementos: barra lateral plegable de lecciones, espacio de trabajo y una única entrada de texto.

**Principios visuales aplicados.**

- Paleta: tinta `#0A0F13`, superficie `#101820`, línea `#22313B`, texto `#EDE8DD`, acento `#E4A93B`, movimiento `#4FC3B0`.
- Una sola familia tipográfica, peso 650 en titulares y `text-wrap: balance`.
- Sin tarjetas idénticas, sombras suaves ni animaciones de entrada escalonadas.
- Movimiento solo en `transform`/`opacity`, con `prefers-reduced-motion`.
- Accesibilidad: *skip link*, `:focus-visible`, etiquetas, `autocomplete`, modal con `aria-modal`, captura de foco y `aria-live`.

## ADR-009 — OpenRouter como única API externa, solo modelos gratuitos

**Contexto.** El usuario configuró una key de OpenRouter con acceso exclusivo a modelos `...:free` y pidió que fuera el único servicio externo. Los defaults anteriores usaban modelos de pago y proveedores de voz externos.

**Decisión.**

- Modelo por defecto: **Free Models Router** (`openrouter/free`), con dos modelos gratuitos de respaldo (`nvidia/nemotron-3.5-super-vl:free`, `recursive/flint-v1.0:free`) para un total de 3 modelos.
- El adaptador aplica la política **3/3**: 3 modelos × 3 intentos por modelo (9 llamadas como máximo), configurable con `LLM_MAX_MODELS` / `LLM_MAX_ATTEMPTS`. El backoff ante 408/429/5xx es exponencial con jitter; en 429 se respeta `Retry-After` si el servidor lo envía (tope 5 s). Sanitiza nombres de herramientas (`plan.write` → `plan_write`) porque varios proveedores rechazan puntos; el registro acepta ambas formas por defensividad.
- Se eliminaron los adaptadores TTS externos: la narración es local (Piper en servidor/navegador, Web Speech como fallback).
- Se limita el número de capturas de pantalla para evitar bucles del modelo en modo revisión: la spec original hablaba de 2 por turno y el código actual aplica un tope de 3 por run.
- Se compacta el historial de mensajes para contener el gasto de tokens en conversaciones largas.

**Consecuencias.** La cuota diaria de modelos gratuitos puede agotarse; el error se reporta de forma explícita. Para regresión se usa `scripts/fake-openrouter.mjs`, un servidor compatible que no consume cuota.

---

## ADR-010 — Poderes enchufables y Foundry de desarrollo

**Contexto.** El agente solo sabía lo que traía el modelo y el estado del mundo: no podía verificar datos recientes ni graficar funciones. El desarrollo del producto era secuencial, sin aislamiento entre tareas.

**Decisión.** Un manifiesto de capacidad (`skill`, `mcp`, `tool`, `model`, `memory`) declara id, tipo, `plane` (`app-agent`, `dev-agent` o `both`), permisos y fuente; el mismo poder se instala una vez y se usa en ambos planos. SearXNG self-hosted es el proveedor principal de búsqueda (guardia SSRF y citas); Jina Reader es opt-in (`JINA_READER=on`, default `off`) y Exa se contempló como respaldo pero hoy no está cableado. `math.plot` usa `mathjs` con whitelist y produce un `functionPlot` con ejes y ticks. Piper da voz en servidor (chunks WAV) y en navegador (WASM), con Web Speech como último fallback. `tools/foundry` orquesta agentes de OpenCode en worktrees con propiedad exclusiva por tarea, handoffs tipados y gates por riesgo; corre en dry-run salvo `--execute`/`--approve`.

**Consecuencias.** ADR-009 queda supersedido: OpenRouter deja de ser la única integración posible, pero con `JINA_READER=off` (default) sigue siendo el único proveedor externo llamado por API; SearXNG es self-hosted y Jina/Exa son opt-in. Piper WASM se carga dinámicamente para no engordar el bundle inicial. Los poderes nuevos se agrupan en `tools/foundry/manifests/` y el detalle técnico vive en `docs/decisions/ADR-010-poderes-y-foundry.md`.
