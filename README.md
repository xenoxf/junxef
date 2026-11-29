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
        → poderes: web.search/web.open (SearXNG + Jina), math.plot (mathjs)
```

## Arranque

```bash
corepack enable
pnpm install
cp .env.example .env      # opcional: sin keys corre el agente local mock
pnpm dev                  # front :5173 · back :3001
```

Con Docker (incluye Postgres, Redis y SearXNG; arranque listo para producción local):

```bash
docker compose up --build
# front http://localhost:8080 · back http://localhost:3001 · SearXNG http://127.0.0.1:8888
```

La app funciona sin claves (agente mock + Web Speech). Para TTS local con Piper, descarga una voz gratuita una sola vez y configura la ruta:

```bash
pnpm voices                      # es_ES-sharvard-medium en ./voices (MIT repo; dataset CC BY 3.0)
PIPER_MODEL=./voices/es_ES-sharvard-medium.onnx pnpm dev
```

En Docker, monta `./voices` en el volumen `piper-voices` y pasa `PIPER_MODEL=/voices/...`.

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
| `pnpm voices` | descarga una voz Piper gratuita |
| `pnpm verify` | todos los gates de calidad en orden |
| `pnpm foundry ...` | control de misiones con agentes de OpenCode |

## Configuración

Ver `.env.example`. **OpenRouter es la única API externa del producto** y solo se usan modelos gratuitos. El principal es **Free Models Router** (`openrouter/free`), con 3 modelos gratuitos de respaldo.

**Restricción estricta:** el adaptador solo acepta identificadores `openrouter/free` o que terminen en `:free`. Cualquier otro modelo (incluido `openrouter/auto`) se rechaza antes de hacer la llamada.

Ante un **429** el adaptador hace **3 reintentos por modelo con backoff exponencial y jitter**; si sigue fallando, rota al siguiente modelo gratuito (hasta 3 modelos × 3 intentos). Un 429 transitorio no se pierde: se obtiene la respuesta del LLM. Si se agota la cuota diaria de todos los modelos gratuitos, el error se reporta de forma explícita.

La narración se sintetiza **en el navegador** (Web Speech como puente, Kokoro local como mejora); el backend nunca llama a proveedores de voz. Sin `OPENROUTER_API_KEY` se usa un agente local determinista para desarrollo y tests.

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

Variables nuevas: `COOKIE_SECURE=true`, `SMTP_URL`, `MAIL_FROM`, `SESSION_TTL_SECONDS`, `ANON_SESSION_TTL_SECONDS`, `PASSWORD_MIN_LENGTH`, `SEARXNG_URL`, `JINA_READER`, `PIPER_BINARY`, `PIPER_MODEL`.

## Poderes del agente y Foundry

- **Investigación:** `web.search` y `web.open` usan un **SearXNG self-hosted** (docker-compose, JSON habilitado) con Exa keyless como respaldo y Jina Reader para leer páginas. Las URLs se validan contra SSRF, se cachean en Redis y se citan en la narración. El texto leído se trata como dato no confiable.
- **Matemáticas:** `math.plot` muestrea expresiones con `mathjs` (sin `eval`) y crea un componente `functionPlot` con ejes, ticks y curva animable. Hay 37 herramientas y 27 componentes en el catálogo.
- **Voz:** Piper corre en el servidor (`PIPER_MODEL` apunta a un `.onnx` de `rhasspy/piper-voices`) y opcionalmente en el navegador mediante WASM; Web Speech es el último fallback. Con `FORCED_ALIGNMENT=on` se usa MMS CTC Viterbi para **karaoke palabra por palabra real**; los pesos MMS son CC-BY-NC-4.0 (revisar licencia antes de uso comercial). Sin alineador se usa Web Speech `onboundary` o una estimación.
- **Evaluación:** `pnpm test:eval` ejecuta 4 casos con rúbrica (100 puntos) contra un LLM real o el servidor fake OpenRouter; `pnpm test:llm` mantiene el smoke rápido.
- **Desarrollo con agentes:** `pnpm foundry plan "<objetivo>"` crea un DAG de tareas con dueños de archivo exclusivos; `pnpm foundry run` es dry-run por defecto y `--execute`/`--approve` aplican gates por riesgo. Ver [`tools/foundry/README.md`](tools/foundry/README.md) y el [ADR-010](docs/decisions/ADR-010-poderes-y-foundry.md).

## Documentación

La documentación completa (incluida la versión para portafolio) está en [`doc/`](doc/README.md):

- [Caso de estudio para portafolio](doc/caso-de-estudio.md) · [Visión y utopía](doc/vision.md)
- [Arquitectura](doc/arquitectura.md) · [API](doc/api.md) · [Decisiones (ADRs)](doc/decisiones.md)
- [Estado actual](doc/estado-actual.md) · [Guía de desarrollo](doc/desarrollo.md)
