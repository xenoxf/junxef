---
name: math-viz
description: Cómo añadir poderes matemáticos al agente de la app (plots, ejes, LaTeX)
---

# math-viz

Usa esta skill cuando una tarea pida gráficos de funciones, ejes o fórmulas en junxef.

## Reglas

1. Nunca uses `eval`. Parsea expresiones con `mathjs` y una whitelist de funciones.
2. Un plot se compone de: `axes` (dominio/rango/ticks), `grid`, `curve` (path SVG muestreado) y `labels`.
3. Muestrea con `samples` entre 200 y 800 puntos; clampa valores fuera de escala.
4. La curva debe ser un componente del catálogo (`functionPlot`) para que el agente pueda animarla con `entity.animate`.
5. Las fórmulas van en `equationCard` con KaTeX saneado, nunca como texto plano.
6. Todo número que dibujes debe venir de la expresión o de los datos, no de coordenadas inventadas a mano.

## Verificación

- `pnpm --filter @junxef/shared test` y `pnpm --filter @junxef/back test`.
- Un golden test debe graficar `sin(x)` y `cos(x)` en `[0, 2π]` con ejes etiquetados.
