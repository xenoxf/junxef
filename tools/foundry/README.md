# @junxef/foundry

Control de misiones para desarrollar `junxef` con agentes autónomos de OpenCode.

No reimplementa OpenCode: usa `opencode run` con sesiones, worktrees y agentes nativos, y añade solo registro de poderes, composición de blueprints, grafo de tareas, gates por riesgo y estado persistente.

## Uso

```bash
pnpm --filter @junxef/foundry build
node tools/foundry/dist/cli.js init "poderes para el agente"
node tools/foundry/dist/cli.js capabilities
node tools/foundry/dist/cli.js blueprints
node tools/foundry/dist/cli.js plan "añadir búsqueda web y gráficos matemáticos"
node tools/foundry/dist/cli.js waves
node tools/foundry/dist/cli.js run            # dry-run: imprime comandos
node tools/foundry/dist/cli.js run --execute  # ejecuta tareas de riesgo bajo
node tools/foundry/dist/cli.js run --approve  # ejecuta todas (aprobación humana explícita)
node tools/foundry/dist/cli.js status
```

El estado vive en `.foundry/state.json` (local, ignorado por git). Cada tarea declara `owns` (rutas de propiedad exclusiva); dos tareas concurrentes con rutas solapadas se rechazan. Las de riesgo bajo corren en worktree propio; las de riesgo medio/alto requieren `--approve`.

## Poderes

`manifests/*.json` son capacidades instalables: `skill`, `mcp`, `tool`, `model`, `memory`. Cada una declara `plane`: `dev-agent`, `app-agent` o `both`. Así un mismo poder (búsqueda web, Piper, visualización matemática) se registra una sola vez y se usa tanto para desarrollar el producto como dentro del agente de la app.

`foundry install` genera:

- `generated/opencode-mcp.json` → fragmento `mcpServers` para tu `opencode.json`.
- `generated/app-tools.json` → herramientas que debe registrar el adaptador de la app.

## Blueprints

- `researcher` (`explore`): investiga con fuentes, riesgo bajo.
- `builder` (`general`): implementa en sus archivos, riesgo medio.
- `reviewer` (`general`): revisa diffs con `code-review`, riesgo bajo.
- `docs` (`general`): documenta y valida enlaces, riesgo bajo.
