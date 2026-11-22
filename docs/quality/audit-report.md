# Auditoría de calidad y seguridad — 2026-11-22

## Resultado

| Comprobación | Estado |
|---|---|
| `pnpm audit --audit-level=moderate` | **0 vulnerabilidades** (antes: 2 critical, 4 high, 20 moderate, 1 low) |
| `pnpm lint` (ESLint + typescript-eslint) | sin errores |
| `pnpm build` | 3 paquetes OK |
| `pnpm typecheck` | 4 tareas OK |
| `pnpm test` | 40 tests (32 back, 6 shared, 2 front) |
| `pnpm test:e2e` | 1 flujo Playwright (landing → registro → lección → logout) |
| Bundle front | 472 KB (151 KB gzip), sin avisos; PixiJS cargado bajo demanda |

## Hallazgos corregidos

1. **Dependencias vulnerables:** nodemailer 7 → 10, Vitest 3 → 4, overrides de `glob`/`minimatch`. Auditoría en 0.
2. **Rate limit falsificable:** se usaba el header `x-session-id`, controlado por el cliente. Ahora usa solo cookie de sesión o IP.
3. **Fuga de memoria en streams:** Redis Streams sin `MAXLEN` y stream en memoria sin límite. Ahora 1000 / 500 entradas.
4. **Cancelación de runs sin autorización:** cualquier usuario podía cancelar el run de otro. Ahora se verifica `run-owner`.
5. **CSP desactivada:** se activa una política restrictiva en producción.
6. **Ruta `/app` protegida con recarga directa:** `ProtectedRoute` no comprobaba la sesión porque `App` no estaba montado. Se movió la comprobación al guardia y se añadió al E2E.
7. **Código OTP generado con `Math.random`:** sustituido por `randomInt` criptográfico.
8. **Código muerto y generador sin `yield`:** corregidos por lint.

## Límites conocidos

- Sin `REDIS_URL`, usuarios y conversaciones viven en memoria (solo desarrollo). En producción, `docker-compose` usa Redis con AOF.
- El modelo `eleven_v4_turbo` se usa por HTTP streaming; si el proveedor exige WebSocket TDD, el circuit breaker conmuta a Cartesia.
- El TTS local (Kokoro) y el prefetch del modelo en el navegador quedan como mejora futura; Web Speech actúa como puente.
- Las prisas de tiempo real no incluyen aún tests de carga.

## Comandos de verificación

```bash
pnpm lint && pnpm audit --audit-level=moderate && pnpm build \
  && pnpm typecheck && pnpm test && pnpm test:e2e
```
