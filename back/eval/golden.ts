export interface GoldenCase {
  id: string;
  goal: string;
  expectTools: string[];
  minNarration: number;
  minEntities: number;
}

/** Realistic, domain-diverse prompts. No case is special-cased in the code. */
export const GOLDEN_CASES: GoldenCase[] = [
  {
    id: "deportes",
    goal: "Quiero aprender a regatear como Messi, en cámara lenta",
    expectTools: ["plan.write", "component.create", "narrate.say", "step.done"],
    minNarration: 2,
    minEntities: 1,
  },
  {
    id: "fisica",
    goal: "Explícame el entrelazamiento cuántico con una animación",
    expectTools: ["plan.write", "component.create", "narrate.say", "step.done"],
    minNarration: 2,
    minEntities: 1,
  },
  {
    id: "matematicas",
    goal: "¿Cómo se deriva una función paso a paso?",
    expectTools: ["plan.write", "component.create", "narrate.say", "step.done"],
    minNarration: 2,
    minEntities: 1,
  },
  {
    id: "biologia",
    goal: "Quiero ver cómo una célula divide su núcleo",
    expectTools: ["plan.write", "component.create", "narrate.say", "step.done"],
    minNarration: 2,
    minEntities: 1,
  },
  {
    id: "historia",
    goal: "Muestra la cronología de la revolución industrial",
    expectTools: ["plan.write", "component.create", "narrate.say", "step.done"],
    minNarration: 2,
    minEntities: 1,
  },
  {
    id: "interrupcion",
    goal: "Repite eso más despacio y acércate al detalle",
    expectTools: ["plan.write", "component.create", "narrate.say", "step.done"],
    minNarration: 2,
    minEntities: 1,
  },
];
