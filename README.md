# junxef

Un profesor visual con agente: le pides un tema y el agente **crea y manipula una escena animada** mientras una voz lo explica. No hay videos pregrabados ni lógica por dominio: el conocimiento vive en el modelo y el código solo provee un mundo, herramientas y un loop.

## Arquitectura

```
/front   React + Vite + TS · Stage SVG/GSAP · adapter PixiJS · AudioScheduler · Zustand
/back    NestJS + hexágono · World Runtime event-sourced · Tool Registry · Agent Loop · SSE/WS · TTS
/shared  DSL validado con Zod · catálogo de componentes · contratos de herramientas y eventos
/tools/foundry  Control de misiones: agentes de OpenCode con skills/MCP, worktrees y gates
```

Flujo:

```
usuario → POST /conversations/:id/messages (202)
        → agente (modos planning → storyboard → building → narrating → reviewing)
        → herramientas tipadas → WorldDelta atómico → Redis Stream
        → SSE /conversations/:id/stream → front renderiza con GSAP
        → voz: Piper local/WASM por WS /ws/narration (fallback Web Speech)
        → poderes: web.search/web.open (SearXNG self-hosted; Jina opt-in), math.plot (mathjs)
```

Política de servicios externos: **OpenRouter es el único proveedor de IA por API**
(modelos `:free`); SearXNG se auto-hospeda en Docker y no es una API de terceros;
Jina Reader y cualquier otro lector externo (p. ej. Exa) son **opt-in** y están
desactivados por defecto (`JINA_READER=off`). Exa hoy no está cableado en el
código: se menciona como opción de diseño, no como funcionalidad activa.

## Arranque

```bash
corepack enable
pnpm install
cp .env.example .env      # opcional: sin keys corre el agente local mock
pnpm dev                  # front :5173 · back :3001
```

Con Docker (incluye Postgres, Redis y SearXNG; imágenes fijadas por digest,
servicios no-root y healthchecks encadenados):

```bash
# Obligatorio: SearXNG no arranca con una clave predecible.
cp .env.example .env                    # si aún no existe
sed -i "s/^SEARXNG_SECRET=.*/SEARXNG_SECRET=$(openssl rand -hex 32)/" .env
docker compose up --build
# front http://localhost:8080 · back http://localhost:3001 · SearXNG http://127.0.0.1:8888
```

`COOKIE_SECURE=true` por defecto en Compose (coherente con producción). Si
pruebas HTTP plano en local, añade `COOKIE_SECURE=false` a tu `.env`; nunca lo
hagas en un despliegue público. El back recibe `TRUST_PROXY=1` porque va detrás
de nginx. El front escucha en 8080 dentro del contenedor para poder correr como
usuario `nginx` sin privilegios.

La app funciona sin claves (agente mock + Web Speech). Para TTS local con Piper, descarga una voz gratuita una sola vez y configura la ruta:

```bash
pnpm voices                      # es_ES-sharvard-medium en ./voices (MIT repo; dataset CC BY 3.0)
PIPER_MODEL=./voices/es_ES-sharvard-medium.onnx pnpm dev
```

En Docker, el Compose ya monta el volumen `piper-voices` en `/voices`: copia la voz ahí (`docker compose cp` o un bind `./voices:/voices`) y pasa `PIPER_MODEL=/voices/...`.

Verificación completa antes de publicar:

```bash
pnpm verify           # build + typecheck + lint + unit + e2e
pnpm test:eval        # rúbrica LLM (backend en marcha; TEST_API para el fake)
```

## Scripts

| Comando | Qué hace |
|---|---|
| `pnpm build` | compila los 3 paquetes |
| `pnpm typecheck` | chequeo estricto de tipos |
| `pnpm test` | tests unitarios + eval harness |
| `pnpm --filter @junxef/back eval` | solo el dataset golden del agente |
| `pnpm test:eval` | eval con LLM real/fake y rúbrica de 100 puntos |
| `pnpm test:e2e` | flujo completo en Playwright |
| `pnpm voices` | descarga una voz Piper gratuita (verifica SHA-256 publicado por HuggingFace) |
| `node scripts/load-test.mjs` | prueba de carga concurrente del flujo POST /messages + SSE |
| `pnpm verify` | todos los gates de calidad en orden |
| `pnpm foundry ...` | control de misiones con agentes de OpenCode |

## Configuración

Ver `.env.example`. Política real de proveedores: **OpenRouter es el único proveedor de IA al que se llama por API**, y solo se usan modelos gratuitos. El principal es **Free Models Router** (`openrouter/free`), con 2 modelos gratuitos de respaldo (3 modelos en total). **SearXNG es self-hosted** (Docker, JSON habilitado) y no cuenta como API externa de terceros. **Jina Reader y Exa son opt-in**: Jina solo se activa con `JINA_READER=on` (por defecto `off`, para mantener una sola API externa); Exa no está implementado en el código actual.

### SEO y URL pública

El front genera `robots.txt` en cada build y, si se define `VITE_SITE_URL` con el origen público (p. ej. `https://junxef.app`), también `sitemap.xml` y las etiquetas `canonical` / `og:url`. Sin esa variable se omiten para no publicar URLs de localhost. El resto de metadatos (Open Graph, Twitter Card y datos estructurados `WebApplication`) están en `front/index.html`, junto con el `lang`, el `h1` oculto y los landmarks semánticos de la interfaz. El bloque JSON-LD está autorizado por hash en la CSP de `front/nginx.conf`: si se edita su contenido, hay que recalcular ese hash.

**Restricción estricta:** el adaptador solo acepta identificadores `openrouter/free` o que terminen en `:free`. Cualquier otro modelo (incluido `openrouter/auto`) se rechaza antes de hacer la llamada.

Ante un **429** el adaptador aplica la política **3/3**: 3 intentos por modelo y 3 modelos como máximo (9 llamadas). El backoff es exponencial con jitter y, si OpenRouter envía `Retry-After`, se respeta (tope 5 s); así un 429 transitorio no se pierde. Agotados los 3 modelos, el error indica explícitamente que la cuota diaria de modelos gratuitos se agotó y qué hacer (añadir 10 créditos o esperar al reset). Los límites son configurables con `LLM_MAX_MODELS` y `LLM_MAX_ATTEMPTS`.

La narración se sintetiza **localmente**: Piper en el servidor cuando se configura `PIPER_MODEL` y Piper WASM en el navegador de forma opcional; Web Speech es el último fallback. El backend **nunca llama a proveedores de voz externos**. Sin `OPENROUTER_API_KEY` se usa un agente local determinista para desarrollo y tests.

### Pruebas con LLM

```bash
pnpm build
node back/dist/main.js &        # con OPENROUTER_API_KEY en .env
pnpm test:llm                   # 4 prompts reales contra modelos free
```

Si se agota la cuota diaria de modelos gratuitos, se puede ejercitar el ciclo completo sin consumirla:

```bash
node scripts/fake-openrouter.mjs &
OPENROUTER_BASE_URL=http://127.0.0.1:4100/api/v1 PORT=3002 node back/dist/main.js &
TEST_API=http://127.0.0.1:3002/api/v1 pnpm test:llm
```

> Los providers gratuitos rechazan nombres de herramientas con punto. El adaptador convierte `plan.write` → `plan_write` al enviar y vuelve a `plan.write` al recibir; el registro también acepta la forma con guion bajo por defensividad.

## Entrada al producto y autentificación

La app abre directamente en el espacio de trabajo **como invitado**, sin pantalla de presentación. Puedes pedir una lección de inmediato. Al crear cuenta, todo lo hecho como invitado se transfiere automáticamente a esa cuenta (`claimGuest`).

- Cuentas con correo y contraseña hasheada con **scrypt** (salt aleatorio).
- Sesiones **opacas en cookies httpOnly / SameSite=Lax / Secure en producción**, con TTL deslizante de 30 días y revocación individual.
- Protección **CSRF** por doble envío de token, **rate limiting** (10 intentos / 15 min en auth, 120 req / min en API) y **helmet**.
- Recuperación de contraseña con código de 6 dígitos por correo (o código de desarrollo si no hay SMTP).
- Cada conversación y mundo pertenece a un usuario; el backend verifica propiedad en todos los endpoints y en el stream SSE. El WebSocket de voz usa un token efímero por run.
- Sin analítica, sin logs de contenido y llaves de proveedores solo en el servidor.

Variables nuevas: `TRUST_PROXY` (`1` en Docker, `0` por defecto), `COOKIE_SECURE=true`, `RESET_SECRET`, `SMTP_URL`, `MAIL_FROM`, `SESSION_TTL_SECONDS`, `ANON_SESSION_TTL_SECONDS`, `PASSWORD_MIN_LENGTH`, `SEARXNG_URL`, `SEARXNG_SECRET`, `JINA_READER`, `PIPER_BINARY`, `PIPER_MODEL`, `FORCED_ALIGNMENT`.

`GET /api/v1/health/metrics` es **público a propósito** y no es analítica: expone solo contadores agregados (runs, fallos, llamadas, tokens, coste estimado y latencia P95), sin prompts, texto del modelo, IDs de sesión ni IP. Los detalle por conversación/run están detrás de endpoints autenticados. Con `METRICS_ENABLED=false` devuelve un snapshot vacío.

## Poderes del agente y Foundry

- **Investigación:** `web.search` y `web.open` usan un **SearXNG self-hosted** (docker-compose, JSON habilitado). Jina Reader es opt-in (`JINA_READER=on`) y Exa no está cableado hoy. Las URLs se validan contra SSRF, se cachean en Redis y se citan en la narración. El texto leído se trata como dato no confiable.
- **Matemáticas:** `math.plot` muestrea expresiones con `mathjs` (sin `eval`) y crea un componente `functionPlot` con ejes, ticks y curva animable. Hay 37 herramientas y 27 componentes en el catálogo.
- **Voz:** Piper corre en el servidor (`PIPER_MODEL` apunta a un `.onnx` de `rhasspy/piper-voices`) y opcionalmente en el navegador mediante WASM; Web Speech es el último fallback. Con `FORCED_ALIGNMENT=on` se usa MMS CTC Viterbi para **karaoke palabra por palabra real**; los pesos MMS son CC-BY-NC-4.0 (revisar licencia antes de uso comercial). Sin alineador se usa Web Speech `onboundary` o una estimación.
- **Evaluación:** `pnpm test:eval` ejecuta 4 casos con rúbrica (100 puntos) contra un LLM real o el servidor fake OpenRouter; `pnpm test:llm` mantiene el smoke rápido.
- **Desarrollo con agentes:** `pnpm foundry plan "<objetivo>"` crea un DAG de tareas con dueños de archivo exclusivos; `pnpm foundry run` es dry-run por defecto y `--execute`/`--approve` aplican gates por riesgo. Ver [`tools/foundry/README.md`](tools/foundry/README.md) y el [ADR-010](docs/decisions/ADR-010-poderes-y-foundry.md).

## Documentación

La documentación completa (incluida la versión para portafolio) está en [`doc/`](doc/README.md):

- [Caso de estudio para portafolio](doc/caso-de-estudio.md) · [Visión y utopía](doc/vision.md)
- [Arquitectura](doc/arquitectura.md) · [API](doc/api.md) · [Decisiones (ADRs)](doc/decisiones.md)
- [Estado actual](doc/estado-actual.md) · [Guía de desarrollo](doc/desarrollo.md)

### Prueba de carga

Sin dependencias nuevas (solo `fetch` y concurrencia). Mide 202 de
`POST /messages`, primer evento SSE y evento `done` para N usuarios en paralelo:

```bash
USERS=10 BASE_URL=http://127.0.0.1:3001/api/v1 node scripts/load-test.mjs
```

Cada usuario crea su propia sesión de invitado y conversación. La salida es JSON
con p50/p95/max y fallos; no imprime prompts ni contenido. El rate limit es por
IP (120 req/min), así que con N alto pueden aparecer 429: usa una instancia
dedicada si quieres medir solo latencia.

### Licencias y riesgo legal

El código y la documentación de este repositorio son **MIT** ([LICENSE](LICENSE)).
Los assets de voz y alineación que se descargan en tiempo de ejecución **no** están
cubiertos por esa licencia ([NOTICE](NOTICE)):

- **Pesos MMS del alineador forzado**: **CC BY-NC 4.0**. El uso comercial
  requiere licencia separada de los titulares. `FORCED_ALIGNMENT=off` por
  defecto y los pesos no se versionan; se descargan a `~/.cache/mms-forced-align`.
- **Voz Piper `es_ES-sharvard-medium`**: código de Piper MIT, pero el **dataset
  Sharvard es CC BY 3.0** (requiere atribución). Otras voces tienen datasets con
  licencias distintas: revisa el `MODEL_CARD` de cada una antes de distribuirla.

**Riesgo legal:** si el producto se explota comercialmente con
`FORCED_ALIGNMENT=on` o se redistribuyen voces/datasets en un contenedor, es
necesario negociar una licencia comercial para MMS y cumplir la atribución de
CC BY 3.0. No basta con la licencia MIT del código. Ver
[NOTICE](NOTICE) para atribución y URLs exactas.

### Preparación de producción

Plan de migraciones versionadas, backups, logging/tracing/error tracking,
feature flags y pruebas de carga (pendientes) en
[`docs/quality/production-readiness.md`](docs/quality/production-readiness.md).
Resultado de las auditorías en
[`docs/quality/audit-report.md`](docs/quality/audit-report.md).
