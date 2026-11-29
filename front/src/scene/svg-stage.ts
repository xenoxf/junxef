import gsap from "gsap";
import {
  DESIGN_TOKENS,
  worldDurationMs,
  type Animation,
  type DesignTone,
  type Entity,
  type World,
} from "@junxef/shared";
import type { Stage, StageInteraction } from "./stage";
import { PlaybackClock, prefersReducedMotion } from "./playback-clock";
import { sceneBackground } from "./scene-background";

const SVG_NS = "http://www.w3.org/2000/svg";

const FORBIDDEN_SVG_TAGS = new Set([
  "script", "foreignobject", "iframe", "object", "embed", "style", "handler",
  "animate", "animatetransform", "set", "audio", "video",
]);

function scrubSvgAttributes(element: Element): void {
  for (const attribute of [...element.attributes]) {
    const name = attribute.name.toLowerCase();
    const value = attribute.value.trim().toLowerCase();
    const isReference = name === "href" || name === "xlink:href" || name === "src";
    if (name.startsWith("on") || name === "style") {
      element.removeAttributeNode(attribute);
    } else if (isReference && /^(javascript|vbscript|data:text\/html)/.test(value)) {
      element.removeAttributeNode(attribute);
    } else if (isReference && !/^(https?:|data:image\/|#|\/|\.\.?\/)/.test(value)) {
      element.removeAttributeNode(attribute);
    }
  }
}

/**
 * Defense in depth: the backend already sanitizes geometry, but markup may
 * come from an older world or a local import. Only a plain <svg> tree with no
 * scripts, event handlers, styles or executable references is imported.
 */
export function sanitizeSvgMarkup(markup: string): string {
  if (typeof DOMParser === "undefined" || typeof XMLSerializer === "undefined") return "";
  try {
    const parsed = new DOMParser().parseFromString(markup, "image/svg+xml");
    const root = parsed.documentElement;
    if (!root || root.localName.toLowerCase() !== "svg") return "";
    if (parsed.getElementsByTagName("parsererror").length > 0) return "";
    for (const element of [root, ...Array.from(root.querySelectorAll("*"))]) {
      if (FORBIDDEN_SVG_TAGS.has(element.localName.toLowerCase())) {
        element.remove();
        continue;
      }
      scrubSvgAttributes(element);
    }
    return new XMLSerializer().serializeToString(root);
  } catch {
    return "";
  }
}

type Proxy = {
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
};

interface Target {
  group: SVGGElement;
  proxy: Proxy;
  base: Proxy;
}

const proxyOf = (entity: Entity): Proxy => ({
  x: entity.transform.x,
  y: entity.transform.y,
  rotation: entity.transform.rotation,
  scaleX: entity.transform.scaleX,
  scaleY: entity.transform.scaleY,
  opacity: entity.style.opacity ?? 1,
});

function resolveColor(entity: Entity, fallback = "#e2e8f0"): string {
  if (entity.style.stroke) return entity.style.stroke;
  if (entity.style.tone) return DESIGN_TOKENS[entity.style.tone as DesignTone]?.color ?? fallback;
  return fallback;
}

function applyTransform(group: SVGGElement, proxy: Proxy): void {
  group.setAttribute(
    "transform",
    `translate(${proxy.x} ${proxy.y}) rotate(${proxy.rotation}) scale(${proxy.scaleX} ${proxy.scaleY})`,
  );
  group.setAttribute("opacity", String(proxy.opacity));
}

function applyFilter(group: SVGGElement, entity: Entity): void {
  const color = resolveColor(entity, "#38bdf8");
  const filters: string[] = [];
  const glow = entity.style.glow ?? (entity.style.emphasis === "strong" ? 8 : 0);
  if (glow > 0) filters.push(`drop-shadow(0 0 ${glow}px ${color})`);
  if (entity.style.blur) filters.push(`blur(${entity.style.blur}px)`);
  group.style.filter = filters.join(" ");
}

type KatexRenderer = { renderToString: (input: string, options?: Record<string, unknown>) => string };

let katexPromise: Promise<KatexRenderer> | null = null;
const loadKatex = (): Promise<KatexRenderer> => {
  katexPromise ??= import("katex").then((loaded) => {
    const module = loaded as unknown as KatexRenderer & { default?: KatexRenderer };
    return module.default ?? module;
  });
  return katexPromise;
};

/** LaTeX en texto con $...$ o \(...\): se renderiza en un foreignObject con KaTeX (trust desactivado). */
function mathTextNode(text: string, fontSize: number, color: string): SVGElement | null {
  const expression = text.startsWith("$") && text.endsWith("$")
    ? text.slice(1, -1)
    : text.startsWith("\\(") && text.endsWith("\\)")
      ? text.slice(2, -2)
      : null;
  if (!expression) return null;
  const holder = document.createElementNS(SVG_NS, "foreignObject");
  holder.setAttribute("x", "0");
  holder.setAttribute("y", String(-fontSize * 1.2));
  holder.setAttribute("width", String(Math.max(120, expression.length * fontSize)));
  holder.setAttribute("height", String(fontSize * 3));
  const div = document.createElement("div");
  div.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  div.style.cssText = `font-size:${fontSize}px;color:${color};line-height:1.4;white-space:nowrap`;
  div.textContent = expression;
  holder.appendChild(div);
  void loadKatex()
    .then((katex) => {
      div.innerHTML = katex.renderToString(expression, {
        throwOnError: false,
        strict: "ignore",
        trust: false,
        output: "html",
      });
    })
    .catch(() => {
      // KaTeX no disponible: el texto plano sigue siendo legible.
    });
  return holder;
}

function drawGeometry(entity: Entity): SVGElement[] {
  const geometry = entity.geometry;
  if (!geometry) return [];
  const stroke = entity.style.stroke ?? resolveColor(entity);
  const width = entity.style.strokeWidth ?? 2;
  const fill = entity.style.fill ?? (geometry.type === "text" ? resolveColor(entity) : "none");
  const nodes: SVGElement[] = [];
  const anchorX = entity.transform.anchorX ?? 0;
  const anchorY = entity.transform.anchorY ?? 0;

  switch (geometry.type) {
    case "rect": {
      const rect = document.createElementNS(SVG_NS, "rect");
      rect.setAttribute("x", String(-geometry.w * anchorX));
      rect.setAttribute("y", String(-geometry.h * anchorY));
      rect.setAttribute("width", String(geometry.w));
      rect.setAttribute("height", String(geometry.h));
      if (geometry.radius) rect.setAttribute("rx", String(geometry.radius));
      rect.setAttribute("fill", fill);
      rect.setAttribute("stroke", stroke);
      rect.setAttribute("stroke-width", String(width));
      nodes.push(rect);
      break;
    }
    case "ellipse": {
      const ellipse = document.createElementNS(SVG_NS, "ellipse");
      ellipse.setAttribute("cx", "0");
      ellipse.setAttribute("cy", "0");
      ellipse.setAttribute("rx", String(geometry.rx));
      ellipse.setAttribute("ry", String(geometry.ry));
      ellipse.setAttribute("fill", fill);
      ellipse.setAttribute("stroke", stroke);
      ellipse.setAttribute("stroke-width", String(width));
      nodes.push(ellipse);
      break;
    }
    case "line": {
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", String(geometry.from.x));
      line.setAttribute("y1", String(geometry.from.y));
      line.setAttribute("x2", String(geometry.to.x));
      line.setAttribute("y2", String(geometry.to.y));
      line.setAttribute("stroke", stroke);
      line.setAttribute("stroke-width", String(width));
      line.setAttribute("stroke-linecap", "round");
      nodes.push(line);
      break;
    }
    case "polyline": {
      const polyline = document.createElementNS(SVG_NS, "polyline");
      polyline.setAttribute("points", geometry.points.map((point) => `${point.x},${point.y}`).join(" "));
      polyline.setAttribute("fill", geometry.closed ? fill : "none");
      polyline.setAttribute("stroke", stroke);
      polyline.setAttribute("stroke-width", String(width));
      polyline.setAttribute("stroke-linejoin", "round");
      nodes.push(polyline);
      break;
    }
    case "path": {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", geometry.d);
      path.setAttribute("fill", entity.style.fill ?? "none");
      path.setAttribute("stroke", stroke);
      path.setAttribute("stroke-width", String(width));
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      nodes.push(path);
      break;
    }
    case "text": {
      const math = mathTextNode(geometry.text, geometry.fontSize, fill);
      if (math) {
        nodes.push(math);
        break;
      }
      const text = document.createElementNS(SVG_NS, "text");
      text.textContent = geometry.text;
      text.setAttribute("font-size", String(geometry.fontSize));
      text.setAttribute("fill", fill);
      text.setAttribute("text-anchor", geometry.align ?? "start");
      text.setAttribute("font-family", geometry.fontFamily ?? "system-ui, sans-serif");
      nodes.push(text);
      break;
    }
    case "svg": {
      const clean = sanitizeSvgMarkup(geometry.markup);
      if (!clean) break;
      try {
        const parsed = new DOMParser().parseFromString(clean, "image/svg+xml");
        const root = parsed.documentElement;
        if (root && root.nodeName.toLowerCase() !== "parsererror") {
          nodes.push(document.importNode(root, true) as unknown as SVGElement);
        }
      } catch {
        // Invalid markup is ignored; the rest of the scene still renders.
      }
      break;
    }
    case "image": {
      if (!geometry.url) break;
      const image = document.createElementNS(SVG_NS, "image");
      image.setAttribute("href", geometry.url);
      image.setAttribute("x", String(-80 * anchorX));
      image.setAttribute("y", String(-50 * anchorY));
      image.setAttribute("width", "160");
      image.setAttribute("height", "100");
      image.setAttribute("preserveAspectRatio", "xMidYMid meet");
      nodes.push(image);
      break;
    }
    case "particle": {
      const count = Math.min(geometry.count, 160);
      for (let i = 0; i < count; i++) {
        const circle = document.createElementNS(SVG_NS, "circle");
        const angle = (i / count) * Math.PI * 2;
        circle.setAttribute("cx", String(Math.cos(angle) * geometry.spread));
        circle.setAttribute("cy", String(Math.sin(angle) * geometry.spread));
        circle.setAttribute("r", "2");
        circle.setAttribute("fill", stroke);
        nodes.push(circle);
      }
      break;
    }
    default:
      break;
  }
  return nodes;
}

const easeFor = (easing?: string): string => {
  switch (easing) {
    case "linear":
      return "none";
    case "easeIn":
      return "power1.in";
    case "easeOut":
      return "power2.out";
    case "easeInOut":
      return "power1.inOut";
    case "back.out":
      return "back.out(1.7)";
    case "elastic.out":
      return "elastic.out(1, 0.5)";
    default:
      return "power1.inOut";
  }
};

export class SvgStage implements Stage {
  readonly kind = "svg" as const;
  readonly degraded = false;
  private svg: SVGSVGElement | null = null;
  private container: HTMLElement | null = null;
  private world: World | null = null;
  private master: gsap.core.Timeline | null = null;
  private readonly clock: PlaybackClock;
  private readonly ownsClock: boolean;
  private readonly targets = new Map<string, Target>();
  private readonly unsubscribeClock: () => void;
  private sceneRoot: SVGGElement | null = null;
  private cameraProxy = { x: 0, y: 0, zoom: 1, rotation: 0 };
  private interaction: StageInteraction | null = null;
  private selectedId: string | null = null;
  private drag: { id: string; startX: number; startY: number; originX: number; originY: number } | null = null;
  private pan: { startX: number; startY: number; cameraX: number; cameraY: number } | null = null;

  setInteraction(handlers: StageInteraction): void {
    this.interaction = handlers;
  }

  clearSelection(): void {
    this.select(null);
  }

  private toSvgPoint(clientX: number, clientY: number): { x: number; y: number } {
    const svg = this.svg;
    if (!svg) return { x: clientX, y: clientY };
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: clientX, y: clientY };
    const local = point.matrixTransform(matrix.inverse());
    return { x: local.x, y: local.y };
  }

  private readonly onEntityPointerDown = (event: PointerEvent, entityId: string): void => {
    event.stopPropagation();
    const entity = this.world?.entities[entityId];
    if (!entity || !this.interaction?.onMove) return;
    const point = this.toSvgPoint(event.clientX, event.clientY);
    this.drag = {
      id: entityId,
      startX: point.x,
      startY: point.y,
      originX: entity.transform.x,
      originY: entity.transform.y,
    };
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    this.select(entityId);
  };

  private readonly onEntityPointerMove = (event: PointerEvent): void => {
    if (!this.drag) return;
    const point = this.toSvgPoint(event.clientX, event.clientY);
    const scale = this.cameraProxy.zoom || 1;
    const delta = this.unrotate(point.x - this.drag.startX, point.y - this.drag.startY);
    this.interaction?.onMove?.(
      this.drag.id,
      this.drag.originX + delta.x / scale,
      this.drag.originY + delta.y / scale,
    );
  };

  private readonly onEntityPointerUp = (): void => {
    this.drag = null;
  };

  private readonly onCanvasPointerDown = (event: PointerEvent): void => {
    if (event.target !== this.svg) return;
    this.select(null);
    if (!this.interaction?.onCamera) return;
    const point = this.toSvgPoint(event.clientX, event.clientY);
    this.pan = { startX: point.x, startY: point.y, cameraX: this.cameraProxy.x, cameraY: this.cameraProxy.y };
  };

  private readonly onCanvasPointerMove = (event: PointerEvent): void => {
    if (!this.pan || !this.interaction?.onCamera) return;
    const point = this.toSvgPoint(event.clientX, event.clientY);
    const delta = this.unrotate(point.x - this.pan.startX, point.y - this.pan.startY);
    this.interaction.onCamera(
      this.pan.cameraX - delta.x,
      this.pan.cameraY - delta.y,
      this.cameraProxy.zoom,
    );
  };

  private readonly onCanvasPointerUp = (): void => {
    this.pan = null;
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (!this.interaction?.onCamera) return;
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    const zoom = Math.min(4, Math.max(0.3, this.cameraProxy.zoom * factor));
    this.interaction.onCamera(this.cameraProxy.x, this.cameraProxy.y, zoom);
  };

  private select(id: string | null): void {
    this.selectedId = id;
    for (const [key, target] of this.targets) {
      if (!key.includes("::")) target.group.dataset.selected = key === id ? "true" : "false";
    }
    this.interaction?.onSelect?.(id);
  }

  /** An injected clock is shared with a Pixi stage that fell back to SVG. */
  constructor(clock?: PlaybackClock) {
    this.clock = clock ?? new PlaybackClock();
    this.ownsClock = !clock;
    this.unsubscribeClock = this.clock.onTick((timeMs) => {
      this.master?.seek(timeMs / 1000);
    });
  }

  mount(container: HTMLElement): void {
    this.container = container;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.style.display = "block";
    svg.style.background = "transparent";
    container.replaceChildren(svg);
    this.svg = svg;
    svg.addEventListener("pointerdown", this.onCanvasPointerDown);
    svg.addEventListener("pointermove", this.onCanvasPointerMove);
    svg.addEventListener("pointerup", this.onCanvasPointerUp);
    svg.addEventListener("pointercancel", this.onCanvasPointerUp);
    svg.addEventListener("wheel", this.onWheel, { passive: false });
  }

  render(world: World): void {
    if (!this.svg) return;
    const previousTime = this.clock.timeMs();
    this.world = world;
    this.clock.setLoop(world.timeline.loop ?? false);
    const duration = Math.max(world.timeline.durationMs, worldDurationMs(world));
    this.clock.setDuration(duration);
    this.rebuild(world);
    this.clock.seek(Math.min(previousTime, duration));
  }

  private rebuild(world: World): void {
    if (!this.svg) return;
    this.master?.kill();
    this.targets.clear();
    this.svg.replaceChildren();
    this.svg.setAttribute("viewBox", `0 0 ${world.viewport.width} ${world.viewport.height}`);
    // Camera rotation is applied to this wrapper: viewBox handles pan/zoom,
    // rotation cannot be expressed in a viewBox alone.
    const sceneRoot = document.createElementNS(SVG_NS, "g");
    sceneRoot.dataset.sceneRoot = "true";
    this.svg.appendChild(sceneRoot);
    this.sceneRoot = sceneRoot;

    const layerNames = [...world.layers];
    for (const entity of Object.values(world.entities)) {
      if (!layerNames.includes(entity.layer)) layerNames.push(entity.layer);
    }
    const layerGroups = new Map<string, SVGGElement>();
    for (const name of layerNames) {
      const group = document.createElementNS(SVG_NS, "g");
      group.dataset.layer = name;
      sceneRoot.appendChild(group);
      layerGroups.set(name, group);
    }

    const entities = Object.values(world.entities);
    const ids = new Set(entities.map((entity) => entity.id));
    const roots = entities.filter((entity) => !entity.parentId || !ids.has(entity.parentId));
    const visited = new Set<string>();
    for (const entity of roots) {
      const layer = layerGroups.get(entity.layer) ?? layerGroups.values().next().value;
      if (layer) this.renderEntity(entity, layer, world, visited);
    }
    // Defensive: cycles or orphaned entities still get rendered once.
    for (const entity of entities) {
      if (visited.has(entity.id)) continue;
      const layer = layerGroups.get(entity.layer) ?? layerGroups.values().next().value;
      if (layer) this.renderEntity(entity, layer, world, visited);
    }

    const master = gsap.timeline({ paused: true });
    this.buildAnimations(world, master);
    this.buildCamera(world, master);
    master.seek(this.clock.timeMs() / 1000);
    this.master = master;
  }

  private renderEntity(
    entity: Entity,
    parent: SVGGElement,
    world: World,
    visited: Set<string>,
  ): void {
    if (visited.has(entity.id)) return;
    visited.add(entity.id);
    const group = document.createElementNS(SVG_NS, "g");
    group.dataset.entity = entity.id;
    group.dataset.selected = entity.id === this.selectedId ? "true" : "false";
    group.style.cursor = "pointer";
    group.addEventListener("pointerdown", (event) => this.onEntityPointerDown(event, entity.id));
    group.addEventListener("pointermove", this.onEntityPointerMove);
    group.addEventListener("pointerup", this.onEntityPointerUp);
    group.addEventListener("pointercancel", this.onEntityPointerUp);
    group.addEventListener("dblclick", (event) => {
      event.stopPropagation();
      this.interaction?.onExplain?.(entity.id);
    });
    parent.appendChild(group);
    applyFilter(group, entity);
    const target: Target = {
      group,
      proxy: proxyOf(entity),
      base: proxyOf(entity),
    };
    this.targets.set(entity.id, target);
    applyTransform(group, target.proxy);
    for (const node of drawGeometry(entity)) group.appendChild(node);

    for (const [partKey, part] of Object.entries(entity.parts ?? {})) {
      const partGroup = document.createElementNS(SVG_NS, "g");
      partGroup.dataset.part = partKey;
      group.appendChild(partGroup);
      applyFilter(partGroup, part);
      const partTarget: Target = {
        group: partGroup,
        proxy: proxyOf(part),
        base: proxyOf(part),
      };
      this.targets.set(`${entity.id}::part:${partKey}`, partTarget);
      if (part.id) this.targets.set(part.id, partTarget);
      applyTransform(partGroup, partTarget.proxy);
      for (const node of drawGeometry(part)) partGroup.appendChild(node);
    }

    for (const child of Object.values(world.entities)) {
      if (child.parentId === entity.id) this.renderEntity(child, group, world, visited);
    }
  }

  /** Resolve a named part using the same key that registered it in renderEntity. */
  private partTargetKey(ownerId: string, name: string | undefined): string | null {
    if (!name) return null;
    const direct = `${ownerId}::part:${name}`;
    if (this.targets.has(direct)) return direct;
    for (const [key, target] of this.targets) {
      if (!key.startsWith(`${ownerId}::part:`)) continue;
      if (target.group.dataset.part === name || target.group.dataset.entity === name) return key;
    }
    return this.targets.has(name) ? name : null;
  }

  private buildAnimations(world: World, master: gsap.core.Timeline): void {
    const lessonDurationMs = Math.max(world.timeline.durationMs, worldDurationMs(world));
    for (const entity of Object.values(world.entities)) {
      for (const animation of entity.meta?.animations ?? []) {
        const key = animation.part
          ? this.partTargetKey(entity.id, animation.part) ?? entity.id
          : entity.id;
        const target = this.targets.get(key);
        if (target) this.addAnimation(animation, target, master, lessonDurationMs);
      }
      for (const [partKey, part] of Object.entries(entity.parts ?? {})) {
        for (const animation of part.meta?.animations ?? []) {
          const key = this.partTargetKey(
            entity.id,
            animation.part ?? partKey ?? part.meta?.role ?? part.id,
          ) ?? (part.id && this.targets.has(part.id) ? part.id : null);
          const target = key ? this.targets.get(key) : undefined;
          if (target) this.addAnimation(animation, target, master, lessonDurationMs);
        }
      }
    }
  }

  private addAnimation(
    animation: Animation,
    target: Target,
    master: gsap.core.Timeline,
    lessonDurationMs: number,
  ): void {
    const property = animation.property;
    const base = target.base[property];
    const keyframes = [...animation.keyframes].sort((a, b) => a.t - b.t);
    if (keyframes.length === 0) return;
    if (prefersReducedMotion()) {
      // No interpolated GSAP tween at all: jump straight to the final pose.
      const last = keyframes.at(-1)!;
      target.proxy[property] = last.value;
      applyTransform(target.group, target.proxy);
      return;
    }
    if (keyframes[0]!.t > 0) keyframes.unshift({ t: 0, value: base });
    const animationDuration = Math.max(
      animation.durationMs,
      keyframes.at(-1)?.t ?? 0,
      1,
    );
    const startMs = animation.startMs ?? 0;
    const repeats = animation.loop
      ? Math.min(20, Math.max(0, Math.ceil(Math.max(0, lessonDurationMs - startMs) / animationDuration) - 1))
      : 0;

    const timeline = repeats > 0 ? gsap.timeline({ repeat: repeats }) : master;
    const offset = repeats > 0 ? 0 : startMs / 1000;
    timeline.set(target.proxy, { [property]: base }, offset);
    let previous = 0;
    for (const keyframe of keyframes) {
      const duration = Math.max(0.001, (keyframe.t - previous) / 1000);
      timeline.to(
        target.proxy,
        {
          [property]: keyframe.value,
          duration,
          ease: easeFor(keyframe.easing),
          onUpdate: () => applyTransform(target.group, target.proxy),
        },
        offset + previous / 1000,
      );
      previous = keyframe.t;
    }
    if (repeats > 0) master.add(timeline, startMs / 1000);
  }

  private buildCamera(world: World, master: gsap.core.Timeline): void {
    const cues = [...world.cameraCues].sort((a, b) => a.atMs - b.atMs);
    if (cues.length === 0) {
      this.cameraProxy = { ...world.camera };
      this.applyCamera(world);
      return;
    }
    this.cameraProxy = {
      x: world.viewport.width / 2,
      y: world.viewport.height / 2,
      zoom: 1,
      rotation: 0,
    };
    if (prefersReducedMotion()) {
      const finalCue = cues.at(-1)!;
      this.cameraProxy = {
        x: finalCue.x,
        y: finalCue.y,
        zoom: finalCue.zoom,
        rotation: finalCue.rotation,
      };
      this.applyCamera(world);
      return;
    }
    this.applyCamera(world);
    for (const cue of cues) {
      const at = cue.atMs / 1000;
      const target = { x: cue.x, y: cue.y, zoom: cue.zoom, rotation: cue.rotation };
      if (cue.durationMs > 0) {
        master.to(this.cameraProxy, {
          ...target,
          duration: cue.durationMs / 1000,
          ease: "power2.inOut",
          onUpdate: () => this.applyCamera(world),
        }, at);
      } else {
        master.set(this.cameraProxy, target, at);
        master.call(() => this.applyCamera(world), undefined, at);
      }
    }
  }

  private applyCamera(world: World): void {
    if (!this.svg) return;
    const width = world.viewport.width / this.cameraProxy.zoom;
    const height = world.viewport.height / this.cameraProxy.zoom;
    const x = this.cameraProxy.x - width / 2;
    const y = this.cameraProxy.y - height / 2;
    this.svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
    this.svg.style.background = sceneBackground(world.viewport.background);
    if (this.sceneRoot) {
      const rotation = this.cameraProxy.rotation;
      if (Math.abs(rotation) > 0.0001) {
        this.sceneRoot.setAttribute(
          "transform",
          `rotate(${rotation} ${this.cameraProxy.x} ${this.cameraProxy.y})`,
        );
      } else {
        this.sceneRoot.removeAttribute("transform");
      }
    }
  }

  /** Inverse camera rotation for pointer deltas (viewBox coordinates). */
  private unrotate(dx: number, dy: number): { x: number; y: number } {
    const radians = (-this.cameraProxy.rotation * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  }

  play(): void {
    if (this.clock.durationMs() <= 0 && this.master) {
      this.clock.setDuration(this.master.duration() * 1000);
    }
    this.clock.play();
  }

  pause(): void {
    this.clock.pause();
  }

  seek(timeMs: number): void {
    this.clock.seek(timeMs);
  }

  time(): number {
    return this.clock.timeMs();
  }

  duration(): number {
    return this.clock.durationMs();
  }

  isPlaying(): boolean {
    return this.clock.isPlaying();
  }

  onTick(listener: (timeMs: number) => void): () => void {
    return this.clock.onTick(listener);
  }

  setRate(rate: number): void {
    this.clock.setRate(rate);
  }

  clear(): void {
    this.clock.pause();
    this.clock.seek(0);
    this.master?.kill();
    this.master = null;
    this.targets.clear();
    this.world = null;
    this.sceneRoot = null;
    if (this.svg) {
      this.svg.replaceChildren();
      this.svg.removeAttribute("viewBox");
      this.svg.style.background = "transparent";
    }
  }

  async capture(): Promise<string> {
    if (!this.svg || !this.world) return "";
    // A cloned, explicitly sized SVG rasterizes reliably: the live element
    // uses 100% sizing for layout, which gives an image no intrinsic size.
    const clone = this.svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", SVG_NS);
    clone.setAttribute("width", String(this.world.viewport.width));
    clone.setAttribute("height", String(this.world.viewport.height));
    const markup = new XMLSerializer().serializeToString(clone);
    const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
    try {
      const image = new Image();
      image.decoding = "async";
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("No se pudo rasterizar la escena"));
        image.src = svgUrl;
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(this.world.viewport.width));
      canvas.height = Math.max(1, Math.round(this.world.viewport.height));
      const context = canvas.getContext("2d");
      if (!context) return svgUrl;
      context.fillStyle = sceneBackground(this.world.viewport.background);
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png");
    } catch {
      return svgUrl;
    }
  }

  destroy(): void {
    this.svg?.removeEventListener("pointerdown", this.onCanvasPointerDown);
    this.svg?.removeEventListener("pointermove", this.onCanvasPointerMove);
    this.svg?.removeEventListener("pointerup", this.onCanvasPointerUp);
    this.svg?.removeEventListener("pointercancel", this.onCanvasPointerUp);
    this.svg?.removeEventListener("wheel", this.onWheel);
    this.clear();
    this.unsubscribeClock();
    if (this.ownsClock) this.clock.destroy();
    this.container?.replaceChildren();
    this.container = null;
    this.svg = null;
  }
}
