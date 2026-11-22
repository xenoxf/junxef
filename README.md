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

## Privacidad

Sin cuentas ni PII: sesiones opacas con TTL (24 h), sin analítica, sin logs de contenido, llaves solo en el servidor, y datos del mundo con expiración automática.

## Documentación

- [Spec técnica](docs/specs/agentic-learning-app-spec.md)
- [Decisiones arquitectónicas](docs/decisions/)
