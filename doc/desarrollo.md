# Guía de desarrollo

## Requisitos

| Herramienta | Versión |
|---|---|
| Node.js | 24 (la usa CI; el código usa APIs modernas de TS/ESM) |
| pnpm | 12.16.1 (`packageManager` en `package.json`, vía `corepack enable`) |
| Docker + Compose | Opcional, para el despliegue local con Redis |

## Estructura del monorepo

```
junxef/
├── front/     @junxef/front   React 19 + Vite 7 + TS · GSAP · Zustand · PixiJS (lazy)
├── back/      @junxef/back    NestJS 11 + TS · hexágono · Vitest
├── shared/    @junxef/shared  contratos Zod + catálogo de componentes (ESM + CJS)
├── e2e/       Playwright (un flujo completo invitado → lección → cuenta)
├── scripts/   fake-openrouter.mjs y llm-smoke.mjs
└── doc/       esta documentación
```

Turbo orquesta `dev`, `build`, `typecheck` y `test` entre paquetes. `shared` se compila en ESM y CJS y se consume como `workspace:*`.

## Arranque

```bash
corepack enable
pnpm install
cp .env.example .env      # opcional: sin key corre el agente mock determinista
pnpm dev                  # front http://localhost:5173 · back http://localhost:3001
```

Con Docker:

```bash
docker compose up --build
# front http://localhost:8080 · back http://localhost:3001 · redis con AOF
```

La app abre directamente en `/` como invitado; no hay pantalla de presentación ni rutas `/login`, `/register` ni `/app`.

## Scripts

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Arranca los tres paquetes en modo watch (turbo). |
| `pnpm build` | Compila `shared` (ESM + CJS), `back` y el bundle de `front`. |
| `pnpm typecheck` | Chequeo estricto de tipos en todos los paquetes. |
| `pnpm lint` | ESLint + typescript-eslint sobre el repo. |
| `pnpm test` | Vitest: tests unitarios, DSL, reducer, herramientas, agente y store. |
| `pnpm --filter @junxef/back eval` | Dataset golden del agente (corrección de herramientas e invariantes). |
| `pnpm test:e2e` | Playwright Chromium; levanta back con agente mock y front automáticamente. |
| `pnpm test:llm` | 4 prompts reales contra modelos gratuitos de OpenRouter (consume cuota). |

## Configuración

Ver `.env.example`. Lo mínimo para desarrollar es **no configurar nada**: sin `OPENROUTER_API_KEY` el backend usa `MockAdapter`, un agente local determinista que permite recorrer todo el producto sin llamadas externas.

Variables importantes:

| Variable | Default | Uso |
|---|---|---|
| `PORT` / `API_PREFIX` | `3001` / `/api/v1` | Servidor HTTP. |
| `CORS_ORIGIN` | `http://localhost:5173` | Origen permitido en desarrollo (`http://localhost:8080` en Docker). |
| `TRUST_PROXY` | `0` | Solo `1` detrás de un proxy de confianza (nginx en Docker); con `0` se ignora `X-Forwarded-For`. |
| `OPENROUTER_API_KEY` | vacía | Único proveedor de IA por API. Vacía ⇒ agente mock. SearXNG es self-hosted; Jina/Exa son opt-in. |
| `PLANNING_MODEL`, `BUILDING_MODEL`, `REVIEW_MODEL` | `openrouter/free` | Modelos por fase. Solo se aceptan `openrouter/free` o IDs que terminen en `:free`. |
| `FALLBACK_MODELS` | 2–3 modelos `:free` | Rotación ante 408/429/5xx con política 3/3 (3 modelos × 3 intentos); 429 respeta `Retry-After`. |
| `LLM_MAX_MODELS`, `LLM_MAX_ATTEMPTS` | `3`, `3` | Límites de la política de reintentos (máx. 5 cada uno). |
| `REDIS_URL` | vacío | Sin él, eventos y caché viven en memoria (solo desarrollo). |
| `DATABASE_URL` | vacío | PostgreSQL opcional; la app funciona sin SQL. |
| `SESSION_TTL_SECONDS` | `2592000` (30 días) | Sesiones de usuario, con TTL deslizante. `ANON_SESSION_TTL_SECONDS` = `604800` (7 días) para invitados. |
| `COOKIE_SECURE` | `false` | `true` en producción (cookies `httpOnly`, `SameSite=Lax`). |
| `PASSWORD_MIN_LENGTH` | `12` | Política de contraseñas. |
| `SMTP_URL`, `MAIL_FROM` | vacío / `no-reply@junxef.local` | Correo de recuperación. |
| `AUTH_DEV_RESET_CODE` | `false` | Devuelve el código OTP en la respuesta; **nunca** en producción. |
| `RESET_SECRET` | vacío | Fija el secreto de códigos para que sobrevivan a reinicios/réplicas. |
| `SEARXNG_URL` / `SEARXNG_SECRET` | vacío / obligatorio en Docker | Buscador self-hosted. El secreto se inyecta por entorno; nunca se versiona. |
| `JINA_READER` | `off` | Opt-in: `on` añade un segundo proveedor externo (r.jina.ai) para leer páginas. |
| `PIPER_BINARY` / `PIPER_MODEL` | `piper` / vacío | Voz local en servidor; sin modelo se usa Web Speech. |
| `FORCED_ALIGNMENT` | `off` | Alineador MMS (pesos CC BY-NC 4.0, ver [NOTICE](../NOTICE)). |

No quedan variables `ELEVENLABS_*` ni `CARTESIA_*` en `.env.example`: se
eliminaron los adaptadores TTS externos. Hoy el backend usa `LocalOnlyTts` o
`PiperTtsAdapter`, siempre en local.

## Pruebas

Cuatro capas complementarias:

1. **Unitarias (Vitest).** `shared/test/dsl.test.ts` valida el DSL; `back/test/` cubre reducer, sanitización, registry, herramientas, auth, agente y eval; `front/test/store.test.ts` cubre el store de Zustand.
2. **Eval del agente.** `back/test/eval.test.ts` ejecuta casos golden multi-dominio y comprueba que el agente usa herramientas correctas, no produce errores de tool y mantiene invariantes del mundo.
3. **E2E (Playwright).** `e2e/learning.spec.ts` recorre: sidebar plegable → petición como invitado → escena con entidades → pausa/reproducción → creación de cuenta → persistencia tras recarga → logout. La configuración fuerza `OPENROUTER_API_KEY: ""` para que el flujo sea determinista y no consuma cuota.
4. **Smoke con LLM real.** `pnpm build && node back/dist/main.js` con key y `pnpm test:llm`. Si se agota la cuota diaria de modelos gratuitos:

```bash
node scripts/fake-openrouter.mjs &
OPENROUTER_BASE_URL=http://127.0.0.1:4100/api/v1 PORT=3002 node back/dist/main.js &
TEST_API=http://127.0.0.1:3002/api/v1 pnpm test:llm
```

Nota: varios providers gratuitos rechazan nombres de herramientas con punto. El adaptador convierte `plan.write` → `plan_write` al enviar y vuelve a `plan.write` al recibir; el registro acepta ambas formas.

**Prueba de carga (herramienta manual, no gate de CI):**
`node scripts/load-test.mjs` lanza N usuarios virtuales (sesión de invitado +
conversación + `POST /messages` + SSE hasta `done`) y muestra p50/p95/max de
latencia y fallos. Sin dependencias nuevas, solo `fetch`. El rate limit es por
IP: con `USERS` alto pueden aparecer 429. Ejecutar contra un despliegue dedicado
y registrar los resultados según el
[plan de producción](../docs/quality/production-readiness.md).

## CI

`.github/workflows/ci.yml` se ejecuta en push y PR a `main`: checkout → Node 24 → corepack → `pnpm install --frozen-lockfile` → lint → `pnpm audit --audit-level=moderate` → build → typecheck → tests unitarios + eval → instalación de Chromium → E2E.

La auditoría de calidad registró 0 vulnerabilidades, 40 tests (32 back, 6 shared, 2 front) y un bundle front de ~472 KB (151 KB gzip) con PixiJS cargado bajo demanda. Esos números son una fotografía de la auditoría, no un valor garantizado en cada commit.

## Operación

- `front/nginx.conf` añade cabeceras de seguridad (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, CSP) y desactiva el buffering para `/api/` para que SSE llegue sin retraso; `/ws/`, para el audio.
- `script-src` no permite `'unsafe-inline'`: el script de tema de `index.html` se autoriza por hash SHA-256 (lee `localStorage` antes del render, sin parpadeo). Si se edita ese script, hay que recalcular el hash en `front/nginx.conf`.
- No hay analítica ni logs de contenido en producción. En desarrollo, `features/debug/log.ts` (`logDev`) sí imprime prompts y eventos; está condicionado a `import.meta.env.DEV`. `GET /health/metrics` es público, pero solo contadores agregados sin datos sensibles.
- Para desplegar: definir `SEARXNG_SECRET` (`openssl rand -hex 32`), `RESET_SECRET` estable y `COOKIE_SECURE=true` (default de Compose); luego `docker compose up --build`. Detalle en el [plan de producción](../docs/quality/production-readiness.md).
- Licencias de modelos/voces: ver [NOTICE](../NOTICE) antes de redistribuir o usar comercialmente.
