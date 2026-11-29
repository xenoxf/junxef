# junxef — caso de estudio para portafolio

> Texto listo para reutilizar en una web de portafolio. Cuenta qué se construyó, por qué se construyó así y qué se aprendió.

## En 30 segundos

> **junxef es un profesor visual con agente.** Le pides un tema y, en lugar de buscar un video, un modelo compone una escena animada en tiempo real mientras una voz lo explica. No hay guiones por dominio: el conocimiento vive en el modelo y en un catálogo de 27 componentes visuales. Un mundo event-sourced guarda cada cambio, así que puedes rebobinar, cambiar la velocidad o pedir una rama alternativa. Todo con una sola API externa (OpenRouter, solo modelos gratuitos), voz en el navegador y entrada inmediata como invitado.

**Ficha**

| | |
|---|---|
| Tipo | Aplicación web full-stack, en desarrollo activo |
| Dominio | Educación / visualización generativa |
| Stack | TypeScript estricto, React 19, NestJS 11, Zustand, GSAP, Zod, Redis, SSE/WebSocket |
| Idea fuerza | Sustituir el video pregrabado por un mundo que el agente dibuja y narra en el momento |
| Estado actual | Producto funcional de extremo a extremo; ver [estado-actual.md](estado-actual.md) |

## El reto

Explicar visualmente cualquier tema tiene un coste de producción alto: alguien debe decidir el guion, dibujar cada fotograma y grabar la voz. El resultado es rígido: si el alumno dice «otra vez más despacio», el video no puede responder. Los asistentes de IA responden con texto; los editores responden con un lienzo vacío.

La pregunta de diseño fue: **¿qué pasaría si el agente fuera el autor de la escena y el alumno pudiera interrumpirlo?**

## La decisión central

No construir un sistema por dominios. En lugar de «módulo de física», «módulo de fútbol» o plantillas de lección, el proyecto separa tres cosas:

1. **Un mundo persistente** con revisiones, eventos, rebobinado y ramas.
2. **Un catálogo de piezas visuales** reutilizables (primitivas y componentes semánticos como `speechBubble`, `equationCard`, `orbitRing`, `comparisonSplit`).
3. **Un agente con herramientas tipadas** que decide qué crear, animar, anotar y decir.

El conocimiento no está en el código: está en el modelo y en el catálogo. Añadir un tema nuevo no requiere desplegar código nuevo.

## Cómo se siente el producto

- La app **abre en el espacio de trabajo como invitado**. No hay *landing* ni registro obligatorio; crear cuenta es opcional y transfiere todo el trabajo previo (`claimGuest`).
- Escribes `«Enseñame a regatear como Messi, en cámara lenta»` y ves cómo aparecen entidades, flechas y globos mientras se narra el paso.
- Hay **un único reloj de lección**: animación, cámara y narración comparten `PlaybackClock`, así que pausar, hacer *seek* o cambiar la velocidad afecta a todo a la vez.
- El agente puede **mirar su propia escena**: pide `world.screenshot`, el navegador captura el SVG y se lo devuelve para corregir su trabajo.
- El profesor puede decir `«vuelve al paso 2»` (`world.rewind`) o `«¿y si…?»` (`world.branch`) porque esas operaciones son herramientas de primera clase.

## Arquitectura en corto

```
Navegador (React + Zustand + GSAP + SVG/Pixi)
   │ REST / SSE / WebSocket
   ▼
NestJS (hexágono)
   ├── Agent Runner → modos → Tool Registry (37 herramientas validadas con Zod)
   ├── World Runtime → deltas atómicos → revisiones → Redis Streams
   ├── SnapshotCoordinator → capturas del navegador de vuelta al modelo
   └── Auth → scrypt + cookies opacas + CSRF + rate limit + propiedad
   │
   └── OpenRouter (únicamente modelos :free, con rotación ante 429)
```

Detalle completo en [arquitectura.md](arquitectura.md) y contratos HTTP en [api.md](api.md).

## Decisiones que vale la pena contar

| Decisión | Trade-off asumido |
|---|---|
| **Stage propio en vez de tldraw** | Más código que mantener, pero control total del timeline, del transporte y del estado del mundo, sin licencias ajenas. |
| **Mundo event-sourced** | Complejidad de revisiones y conflictos (409) a cambio de rebobinado, ramas y auditoría de lo que hizo el agente. |
| **37 herramientas con *progressive disclosure*** | El modelo solo ve las herramientas de su fase (`planning`, `storyboard`, `building`, `narrating`, `reviewing`), lo que reduce errores y coste. |
| **Un solo proveedor de IA y solo modelos gratuitos** | Cuota diaria limitada; se mitigó con Free Models Router, 3 intentos por modelo con jitter, compactación del historial y un servidor falso para tests. |
| **Voz local** | Piper en servidor y en navegador (WASM) con Web Speech como último fallback: elimina proveedores externos, coste y latencia de red. El alineador MMS opcional tiene licencia no comercial (ver [NOTICE](../NOTICE)). |
| **Invitado con trabajo reclamable** | Complejidad extra en la verificación de propiedad (`authOwnerId`) a cambio de cero fricción en el primer uso. |
| **Deltas reconstruidos desde el servidor** | El front no aplica operaciones localmente: ante `world_delta` vuelve a pedir el mundo. Más requests, pero una sola fuente de verdad y protección frente a streams reanudados. |

## Qué demuestra técnicamente

- **Diseño de contratos**: un paquete `shared` con Zod usado por ambos lados; invalidar un argumento de herramienta es un error tipado y accionable para el modelo.
- **Arquitectura limpia en backend**: puertos (`LlmPort`, `TtsPort`, `EventStream`, repositorios) y adaptadores intercambiables; sin key, el mock permite desarrollar y hacer E2E sin red.
- **Sistemas en tiempo real**: SSE reanudable con `Last-Event-ID` para el control y WebSocket con token efímero para el audio, con filtrado de eventos por `runId`.
- **Animación sincronizada**: timelines GSAP *seek* por un reloj común en lugar de ejecutarse libremente; captura del stage a PNG para que el agente se auto-evalue.
- **Seguridad aplicada**: `scrypt`, sesiones opacas en cookies `httpOnly`/`SameSite`, CSRF de doble envío, rate limiting por cookie/IP (no por header del cliente), sanitización de SVG con allowlist y verificación de propiedad en cada endpoint y stream.
- **Ingeniería de costes y calidad**: rotación ante 429, tope de 3 capturas por lección, compactación de mensajes, CI con lint + audit + build + typecheck + tests + E2E y 0 vulnerabilidades en la última auditoría.

## Resultados verificables

- Flujo completo cubierto por Playwright: invitado → lección → escena con entidades → pausa/reproducción → cuenta → persistencia → logout.
- Evaluación del agente con dataset golden: corrección de llamadas a herramientas e invariantes del mundo.
- Auditoría de calidad: 0 vulnerabilidades (`pnpm audit --audit-level=moderate`), lint y build limpios, ~40 tests unitarios, bundle front ~472 KB (151 KB gzip) con PixiJS en un *chunk* aparte.

## Lo que queda por hacer (honestidad)

- La cuota de modelos gratuitos puede agotarse; el error se informa, pero la experiencia se degrada.
- Web Speech no puede hacer *seek*: si el usuario salta tarde en la lección, la voz puede quedar silenciosa.
- El adaptador PixiJS **está activo**: se conmuta por `world.renderer` (`scene.renderer`); SVG sigue siendo el default. Kokoro no está implementado (Piper sí).
- Sin `REDIS_URL`, el estado vive en memoria (apto solo para desarrollo).
- Las variables TTS históricas ya no están en `.env.example`; queda ampliar la cobertura E2E y ejecutar/validar pruebas de carga (`scripts/load-test.mjs`).

Ver [visión.md](vision.md) para la utopía y [estado-actual.md](estado-actual.md) para el inventario exacto.
