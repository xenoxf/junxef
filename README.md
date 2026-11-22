# junxef

Un profesor visual con agente: le pides un tema y el agente **crea y manipula una escena animada** mientras una voz lo explica. No hay videos pregrabados ni lógica por dominio: el conocimiento vive en el modelo y el código solo provee un mundo, herramientas y un loop.

## Arquitectura

```
/front   React + Vite + TS · Stage SVG/GSAP · adapter PixiJS · AudioScheduler · Zustand
/back    NestJS + hexágono · World Runtime event-sourced · Tool Registry · Agent Loop · SSE/WS · TTS
/shared  DSL validado con Zod · catálogo de componentes · contratos de herramientas y eventos
```

Flujo:

```
usuario → POST /conversations/:id/messages (202)
        → agente (modos planning → storyboard → building → narrating → reviewing)
        → herramientas tipadas → WorldDelta atómico → Redis Stream
        → SSE /conversations/:id/stream → front renderiza con GSAP
        → voz: audio chunks por WS /ws/narration (fallback Web Speech)
```

## Arranque

```bash
corepack enable
pnpm install
cp .env.example .env      # opcional: sin keys corre el agente local mock
pnpm dev                  # front :5173 · back :3001
```

Con Docker:

```bash
docker compose up --build
# front http://localhost:8080 · back http://localhost:3001
```

## Scripts

| Comando | Qué hace |
|---|---|
| `pnpm build` | compila los 3 paquetes |
| `pnpm typecheck` | chequeo estricto de tipos |
| `pnpm test` | tests unitarios + eval harness |
| `pnpm --filter @junxef/back eval` | solo el dataset golden del agente |

## Configuración

Ver `.env.example`. Sin `OPENROUTER_API_KEY` se usa un agente local determinista para desarrollo. Sin keys de TTS la narración cae a Web Speech en el navegador. Con ambas keys de ElevenLabs y Cartesia, ElevenLabs es primario y Cartesia failover.

## Entrada al producto y autentificación

La app abre directamente en el espacio de trabajo **como invitado**, sin pantalla de presentación. Puedes pedir una lección de inmediato. Al crear cuenta, todo lo hecho como invitado se transfiere automáticamente a esa cuenta (`claimGuest`).

- Cuentas con correo y contraseña hasheada con **scrypt** (salt aleatorio).
- Sesiones **opacas en cookies httpOnly / SameSite=Lax / Secure en producción**, con TTL deslizante de 30 días y revocación individual.
- Protección **CSRF** por doble envío de token, **rate limiting** (10 intentos / 15 min en auth, 120 req / min en API) y **helmet**.
- Recuperación de contraseña con código de 6 dígitos por correo (o código de desarrollo si no hay SMTP).
- Cada conversación y mundo pertenece a un usuario; el backend verifica propiedad en todos los endpoints y en el stream SSE. El WebSocket de voz usa un token efímero por run.
- Sin analítica, sin logs de contenido y llaves de proveedores solo en el servidor.

Variables nuevas: `COOKIE_SECURE=true`, `SMTP_URL`, `MAIL_FROM`, `SESSION_TTL_SECONDS`, `PASSWORD_MIN_LENGTH`.

## Documentación

- [Spec técnica](docs/specs/agentic-learning-app-spec.md)
- [Decisiones arquitectónicas](docs/decisions/)
