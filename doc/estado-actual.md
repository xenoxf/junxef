# Estado actual del proyecto

> Inventario honesto de lo que existe hoy en el repositorio. Esta documentación se escribió revisando el árbol de trabajo el **28 de noviembre de 2026**; algunas mejoras recientes (reloj de reproducción, coordinator de capturas, compactación de mensajes, nueva UI) estaban aún sin confirmar en `main` en ese momento.

## Lo que ya funciona de extremo a extremo

| Área | Estado | Notas |
|---|---|---|
| Entrada al producto | ✅ | App-first en `/`, sesión de invitado, sin *landing* ni registro obligatorio. |
| Cuentas y sesiones | ✅ | `scrypt`, cookies opacas `httpOnly`, CSRF, rate limit, recuperación por correo, revocación de sesiones. |
| Reclamo del trabajo | ✅ | `claimGuest` transfiere conversaciones y mundos al registrarse/entrar. |
| Chat → lección | ✅ | `POST /messages` devuelve 202 y el run continúa en segundo plano; eventos por SSE. |
| Agente con herramientas | ✅ | 5 modos y 35 herramientas validadas con Zod; registro con *progressive disclosure*. |
| Mundo persistente | ✅ | Event-sourced, revisiones atómicas, `rewind`, `branch`, snapshots y sanitización. |
| Auto-observación | ✅ | `world.screenshot` → el navegador captura el stage → `SnapshotCoordinator` entrega la imagen al agente con timeout y fallback. |
| Render de escena | ✅ | Stage SVG/GSAP con jerarquía de entidades, capas, animaciones por keyframes, cámara y anotaciones. Adaptador PixiJS disponible. |
| Reloj de lección | ✅ | `PlaybackClock` único para animación, cámara y narración; play/pause/seek/rate/loop. |
| Narración | ✅ (con matices) | Segmentos con tiempos en el mundo; voz generada en el navegador vía Web Speech. La envelope WS de audio existe, pero hoy no hay chunks reales. |
| Tema claro/oscuro | ✅ | Tokens Material 3, persistencia en `localStorage`, respeto a `prefers-color-scheme`. |
| Accesibilidad | ✅ | Skip link, foco visible y capturado en modal, `aria-live`, `inert`, `prefers-reduced-motion`. |
| Seguridad perimetral | ✅ | Helmet, CSP en nginx, sanitización de SVG con allowlist, propiedad verificada en HTTP/SSE/WS, token de audio de un solo uso. |
| Pruebas | ✅ | Vitest (unit + eval del agente), Playwright E2E del flujo completo, `pnpm test:llm` con modelos reales y arnés falso de OpenRouter. |
| CI | ✅ | lint + audit + build + typecheck + tests + E2E en push/PR a `main`. |

## Lo que está implementado pero no se usa (o está a medias)

- **PixiJS.** Existe `PixiStage` con la misma interfaz que `SvgStage` y se carga en un *chunk* aparte, pero `App.tsx` siempre crea el stage SVG y no consulta `world.renderer`.
- **Audio por WebSocket.** `NarrationService` emite `audio.start/chunk/end`, pero el adaptador es `LocalOnlyTts` y devuelve cero chunks; en la práctica se usa Web Speech. El campo `audioUrl` del evento SSE de narración tampoco se consume.
- **Kokoro.** Se menciona como mejora en README y en comentarios, pero no hay implementación ni en front ni en back.
- **Configuración TTS histórica.** `ELEVENLABS_*` y `CARTESIA_*` permanecen en `.env.example`, `configuration.ts` y `docker-compose.yml`, aunque ya no tienen efecto.
- **`ComponentPalette`.** Componente de front que consume `GET /components`, pero no está montado en la UI actual.
- **Estados de run.** El store define `starting` y `error` como estados, pero la UI usa sobre todo `running`, `done` y un mensaje de error de texto.
- **`docs/` anterior.** La documentación antigua (spec y 9 ADRs) está borrada en el árbol de trabajo; el README de la raíz todavía apunta a esas rutas. Esta carpeta `doc/` la sustituye como documentación de portafolio.
- **Contratos disponibles pero no alcanzables.** `world.commit` existe en el esquema compartido pero no está en los conjuntos por modo (los commits son automáticos) y `agent_thought` está definido como evento SSE pero el runner no lo emite.
- **Desajustes documentales menores.** El README y `.env.example` hablan de «3 reintentos por modelo» cuando el código hace 3 intentos en total; y `SESSION_TTL_SECONDS=86400` en el ejemplo deja las sesiones de usuario en 1 día pese a documentar 30.

## Límites conocidos

- **Cuota de modelos gratuitos.** Si se agotan los modelos `:free`, el agente lo reporta explícitamente; el arnés `fake-openrouter.mjs` permite ejercitar el ciclo completo sin consumirla.
- **Web Speech no puede hacer *seek*.** Si el usuario salta tarde en la lección, la voz puede quedar silenciosa (el audio es en vivo, no un archivo buscable).
- **Persistencia.** Sin `REDIS_URL`, los eventos y la caché viven en memoria: apto para desarrollo, no para producción. PostgreSQL es opcional.
- **Cobertura E2E.** Hay un único flujo Playwright. No hay aún pruebas de carga para el tiempo real.
- **Logs de desarrollo.** `logDev` imprime prompts y eventos solo cuando `import.meta.env.DEV`; en producción está desactivado.
- **Token de audio.** El WS se autoriza con un token efímero ligado al `runId` (un solo uso, 600 s), pero no se comprueba contra el `userId` del socket.
- **Sin métricas de producto todavía.** Los objetivos de latencia y FPS de la spec son metas de diseño, no mediciones publicadas.

## Métricas de la última auditoría (referencia histórica)

| Comprobación | Resultado |
|---|---|
| `pnpm audit --audit-level=moderate` | 0 vulnerabilidades (antes: 2 critical, 4 high, 20 moderate, 1 low) |
| `pnpm lint` | sin errores |
| `pnpm build` / `pnpm typecheck` | 3 paquetes / 4 tareas OK |
| `pnpm test` | 40 tests (32 back, 6 shared, 2 front) |
| `pnpm test:e2e` | 1 flujo completo |
| Bundle front | ~472 KB (151 KB gzip), sin avisos; PixiJS bajo demanda |

La auditoría también corrigió, entre otros: rate limit falsificable por header, fugas de memoria en streams sin `MAXLEN`, cancelación de runs sin autorización, CSP desactivada, guardia de ruta con recarga directa y OTP generado con `Math.random`.

## Hoja de ruta sugerida

**Corto plazo**

1. Limpiar variables TTS obsoletas y unificar la documentación (`README.md` → esta carpeta).
2. Cablear `world.renderer` al factory del stage para activar PixiJS donde aporte.
3. Ampliar E2E a rebobinado, ramas y reconexión SSE.

**Medio plazo**

4. Implementar Kokoro local para evitar la dependencia de Web Speech y permitir *seek*.
5. Persistencia estándar con PostgreSQL y migraciones expand-contract.
6. Memoria del alumno y adaptación del plan a su historial.

**Largo plazo**

7. Interacción por voz, escenas compartidas y exportación de lecciones.
8. Transportes visuales adicionales (WebGPU / 3D) y evaluación de comprensión.

La visión completa está en [vision.md](vision.md).
