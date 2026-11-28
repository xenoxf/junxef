import type { Task } from "./types.js";

export interface Wave {
  index: number;
  taskIds: string[];
}

export interface GraphResult {
  waves: Wave[];
  errors: string[];
}

const ancestorsOf = (task: Task, byId: Map<string, Task>): Set<string> => {
  const result = new Set<string>();
  const stack = [...task.dependsOn];
  while (stack.length > 0) {
    const id = stack.pop();
    if (!id || result.has(id)) continue;
    result.add(id);
    const parent = byId.get(id);
    if (parent) stack.push(...parent.dependsOn);
  }
  return result;
};

const overlaps = (a: string[], b: string[]): boolean =>
  a.some((left) =>
    b.some((right) => left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`)),
  );

/** Topological waves plus ownership checks. Two tasks in a wave must not touch the same paths. */
export const buildWaves = (tasks: Task[]): GraphResult => {
  const errors: string[] = [];
  const byId = new Map(tasks.map((task) => [task.id, task]));
  for (const task of tasks) {
    for (const dependency of task.dependsOn) {
      if (!byId.has(dependency)) errors.push(`Tarea ${task.id}: dependencia inexistente ${dependency}`);
    }
    if (task.dependsOn.includes(task.id)) errors.push(`Tarea ${task.id}: dependencia circular directa`);
  }
  if (errors.length > 0) return { waves: [], errors };

  const pending = new Set(tasks.map((task) => task.id));
  const waves: Wave[] = [];
  let index = 0;
  while (pending.size > 0) {
    const ready = tasks.filter(
      (task) => pending.has(task.id) && task.dependsOn.every((id) => !pending.has(id)),
    );
    if (ready.length === 0) {
      errors.push(`Ciclo detectado entre: ${[...pending].join(", ")}`);
      break;
    }
    for (let i = 0; i < ready.length; i++) {
      for (let j = i + 1; j < ready.length; j++) {
        const first = ready[i]!;
        const second = ready[j]!;
        const firstAncestors = ancestorsOf(first, byId);
        const secondAncestors = ancestorsOf(second, byId);
        const related = firstAncestors.has(second.id) || secondAncestors.has(first.id);
        if (!related && overlaps(first.owns, second.owns)) {
          errors.push(
            `Conflicto de propiedad: ${first.id} y ${second.id} ambos escriben ${first.owns.filter((path) => second.owns.includes(path)).join(", ") || "rutas solapadas"}`,
          );
        }
      }
    }
    waves.push({ index: index++, taskIds: ready.map((task) => task.id) });
    for (const task of ready) pending.delete(task.id);
  }
  return { waves, errors };
};

export const taskPrompt = (task: Task, handoffs: string[]): string => {
  const sections = [
    `MISIÓN: ${task.goal}`,
    `TAREA: ${task.id}`,
    `ARCHIVOS DE TU PROPIEDAD EXCLUSIVA: ${task.owns.join(", ") || "(ninguno)"}`,
    `NO modifiques archivos fuera de esa lista. NO hagas git commit. Preserva cambios del usuario.`,
    `CRITERIOS DE ACEPTACIÓN:\n${task.acceptance.map((item) => `- ${item}`).join("\n")}`,
  ];
  if (handoffs.length > 0) {
    sections.push(`HANDOFFS DE TAREAS ANTERIORES:\n${handoffs.join("\n---\n")}`);
  }
  sections.push(
    `Al terminar, devuelve un HANDOFF en JSON con: taskId, summary, artifacts, decisions, openQuestions, tests, risks.`,
  );
  return sections.join("\n\n");
};
