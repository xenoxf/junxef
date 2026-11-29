# ADR-011: Checklist de v1 de mercado

- **Contexto:** la app ya enseña con herramientas, voz y sesiones, pero para una primera versión de mercado hacen falta gates de calidad, observabilidad y un arranque reproducible sin servicios de pago.
- **Decisión:**
  - `docker compose up --build` levanta back, front, Postgres, Redis y SearXNG con volúmenes persistentes y healthchecks. Sin claves funciona con agente mock y Web Speech.
  - `pnpm verify` ejecuta build, typecheck, lint, tests unitarios y E2E; `pnpm test:eval` aplica una rúbrica de 100 puntos contra un LLM real o el servidor fake; CI ejecuta ambos.
  - Observabilidad agregada (runs, fallos, P95, tokens/coste) sin registrar prompts ni contenido; métricas consultables en `/api/v1/health/metrics`.
  - Seguridad perimetral reforzada: validación estricta del token WS, coincidencia exacta de rutas de auth en rate limiting y snapshots que no se resuelven con mundos/revisiones ajenos.
  - Voz Piper y alineación MMS son opcionales y gratuitas; `pnpm voices` descarga una voz, `FORCED_ALIGNMENT=on` activa karaoke real. Las licencias de los pesos MMS (CC-BY-NC-4.0) y del dataset de la voz se documentan antes de distribución comercial.
- **Consecuencias:** la v1 es desplegable con herramientas gratuitas y sin dependencias de pago. Quedan fuera pruebas de carga y analítica de adopción, que requieren datos reales de uso.
