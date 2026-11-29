# Documentación de junxef

> Un profesor visual con agente: pides un tema y una escena animada cobra vida mientras una voz lo explica.

Este directorio contiene la documentación del proyecto, pensada tanto para quien quiere **entenderlo por dentro** como para quien quiere **contarlo en un portafolio**.

## Empieza aquí

| Documento | Para qué sirve |
|---|---|
| **[caso-de-estudio.md](caso-de-estudio.md)** | La narrativa de portafolio: reto, decisión central, arquitectura, trade-offs, resultados y aprendizajes. |
| **[vision.md](vision.md)** | El objetivo y la utopía: hacia dónde va el proyecto y por qué. |
| **[arquitectura.md](arquitectura.md)** | Cómo está construido: capas, flujo de datos, agente, mundo, render y seguridad. |
| **[api.md](api.md)** | Contratos HTTP, SSE y WebSocket. |
| **[decisiones.md](decisiones.md)** | ADRs: por qué se eligió cada camino (y qué decisiones se descartaron). |
| **[estado-actual.md](estado-actual.md)** | Qué está implementado hoy, qué es deuda y qué queda pendiente. |
| **[desarrollo.md](desarrollo.md)** | Cómo arrancar, configurar, probar y desplegar. |
| **[audit-report.md](../docs/quality/audit-report.md)** | Auditorías de calidad y seguridad (histórico y estado actual). |
| **[production-readiness.md](../docs/quality/production-readiness.md)** | Plan de producción: migraciones, backups, observabilidad, feature flags y carga. |

## Resumen ejecutivo

- **Producto.** No hay videos pregrabados ni lógica por dominio: el agente crea y manipula una escena mientras narra. El conocimiento vive en el modelo y en un catálogo de 27 componentes.
- **Arquitectura.** Monorepo TypeScript: `front` (React + Zustand + GSAP), `back` (NestJS hexagonal), `shared` (contratos Zod). Comunicación por REST, SSE reanudable y WebSocket.
- **Núcleo.** `World Runtime` event-sourced con revisiones atómicas, 37 herramientas tipadas con *progressive disclosure* por fases y un reloj único que sincroniza animación, cámara y voz.
- **Restricciones de producto.** OpenRouter es el único proveedor de IA por API y solo con modelos gratuitos; SearXNG es self-hosted y Jina/Exa son opt-in (`JINA_READER=off` por defecto); la voz es local (Piper/Web Speech); la app entra como invitado y permite reclamar el trabajo al crear cuenta.
- **Calidad.** CI con lint, audit, build, typecheck, tests unitarios + eval del agente y E2E con Playwright usando un agente mock determinista.

## Arranque rápido

```bash
corepack enable && pnpm install
cp .env.example .env      # opcional: sin key se usa el agente local
pnpm dev                  # front :5173 · back :3001
```

También: definir `SEARXNG_SECRET` en `.env` y `docker compose up --build` (front :8080, back :3001, Redis con AOF, SearXNG self-hosted).

## Convención de este directorio

Los documentos distinguen explícitamente tres planos:

1. **Utopía** — el objetivo al que aspira el proyecto ([vision.md](vision.md)).
2. **Realidad** — lo que el código hace hoy ([arquitectura.md](arquitectura.md), [api.md](api.md), [estado-actual.md](estado-actual.md)).
3. **Razonamiento** — por qué se hizo así ([decisiones.md](decisiones.md), [caso-de-estudio.md](caso-de-estudio.md)).

Cuando un documento menciona una capacidad como «futura», está marcada como tal: no se presenta como implementada.
