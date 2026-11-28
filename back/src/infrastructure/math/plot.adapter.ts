import { compile } from "mathjs";

export interface PlotRequest {
  expression: string;
  domain: [number, number];
  samples?: number;
  width?: number;
  height?: number;
  range?: [number, number];
}

export interface PlotTick {
  x: number;
  y: number;
  label: string;
}

export interface PlotResult {
  expression: string;
  domain: [number, number];
  range: [number, number];
  width: number;
  height: number;
  padding: number;
  d: string;
  points: Array<{ x: number; y: number }>;
  xTicks: PlotTick[];
  yTicks: PlotTick[];
  xAxis: { from: { x: number; y: number }; to: { x: number; y: number } };
  yAxis: { from: { x: number; y: number }; to: { x: number; y: number } };
}

const SAFE_TOKENS = /^[0-9A-Za-z\s+\-*/^(),.%_]+$/;
const ALLOWED_NAMES = ["PI", "E", "e", "sin", "cos", "tan", "asin", "acos", "atan", "sqrt", "abs", "log", "exp", "floor", "ceil", "round", "min", "max", "pow"];

/** Sin eval: se valida el alfabeto y luego se compila con mathjs. */
export const assertSafeExpression = (expression: string): void => {
  if (!expression.trim() || expression.length > 300) throw new Error("Expresión vacía o demasiado larga");
  if (!SAFE_TOKENS.test(expression)) throw new Error("Expresión contiene caracteres no permitidos");
  const identifiers = expression.match(/[A-Za-z_]+/g) ?? [];
  for (const identifier of identifiers) {
    if (identifier !== "x" && !ALLOWED_NAMES.includes(identifier)) {
      throw new Error(`Símbolo no permitido: ${identifier}`);
    }
  }
};

const round = (value: number): number => Math.round(value * 100) / 100;

const niceTicks = (min: number, max: number, count = 5): number[] => {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) return [min];
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, index) => round(min + step * index));
};

/** Muestrea una función y genera un path SVG con ejes y ticks. */
export const plotFunction = (request: PlotRequest): PlotResult => {
  assertSafeExpression(request.expression);
  const [minX, maxX] = request.domain;
  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || minX >= maxX) {
    throw new Error("Dominio inválido: se espera [min, max] con min < max");
  }
  const samples = Math.min(Math.max(request.samples ?? 300, 20), 1200);
  const width = Math.min(Math.max(request.width ?? 480, 200), 1600);
  const height = Math.min(Math.max(request.height ?? 300, 160), 1200);
  const padding = 44;

  const evaluate = compile(request.expression);
  const values: Array<{ x: number; y: number }> = [];
  for (let index = 0; index <= samples; index++) {
    const x = minX + ((maxX - minX) * index) / samples;
    const raw = evaluate.evaluate({ x }) as unknown;
    const y = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(y)) values.push({ x: round(x), y });
  }
  if (values.length < 2) throw new Error("La función no produjo puntos finitos en el dominio");

  const rawMinY = Math.min(...values.map((point) => point.y));
  const rawMaxY = Math.max(...values.map((point) => point.y));
  const span = rawMaxY - rawMinY || 1;
  const [minY, maxY] = request.range ?? [rawMinY - span * 0.1, rawMaxY + span * 0.1];

  const toPxX = (x: number): number => padding + ((x - minX) / (maxX - minX)) * (width - padding * 2);
  const toPxY = (y: number): number => height - padding - ((y - minY) / (maxY - minY)) * (height - padding * 2);

  const d = values
    .map((point, index) => `${index === 0 ? "M" : "L"} ${round(toPxX(point.x))} ${round(toPxY(point.y))}`)
    .join(" ");

  const xTicks = niceTicks(minX, maxX).map((value) => ({
    x: round(toPxX(value)),
    y: height - padding,
    label: String(round(value)),
  }));
  const yTicks = niceTicks(minY, maxY).map((value) => ({
    x: padding,
    y: round(toPxY(value)),
    label: String(round(value)),
  }));

  return {
    expression: request.expression,
    domain: [minX, maxX],
    range: [round(minY), round(maxY)],
    width,
    height,
    padding,
    d,
    points: values.map((point) => ({ x: point.x, y: round(point.y) })),
    xTicks,
    yTicks,
    xAxis: { from: { x: padding, y: height - padding }, to: { x: width - padding, y: height - padding } },
    yAxis: { from: { x: padding, y: height - padding }, to: { x: padding, y: padding } },
  };
};
