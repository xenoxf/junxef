import { Application, Container, Graphics, Sprite, Text, Texture } from "pixi.js";
import gsap from "gsap";
import {
  DESIGN_TOKENS,
  worldDurationMs,
  type Animation,
  type DesignTone,
  type Entity,
  type World,
} from "@junxef/shared";
import type { Stage } from "./stage";
import { PlaybackClock } from "./playback-clock";

const toColor = (value: string | undefined, fallback = 0xffffff): number => {
  if (!value) return fallback;
  if (value.startsWith("#")) {
    const hex = value.slice(1);
    const normalized = hex.length === 3 ? hex.split("").map((char) => char + char).join("") : hex;
    if (/^[0-9a-f]{6}$/i.test(normalized)) return Number.parseInt(normalized, 16);
  }
  const token = Object.entries(DESIGN_TOKENS).find(([, tokens]) => tokens.color === value)?.[0];
  return token ? toColor(DESIGN_TOKENS[token as DesignTone]?.color, fallback) : fallback;
};

/** Muestrea cualquier path SVG con el parser nativo del navegador (curvas incluidas). */
const sampleSvgPath = (d: string, steps = 240): Array<{ x: number; y: number }> => {
  if (typeof document === "undefined") return [];
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  try {
    const length = path.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) return [];
    const count = Math.min(600, Math.max(8, Math.round(steps)));
    return Array.from({ length: count + 1 }, (_, index) => {
      const point = path.getPointAtLength((length * index) / count);
      return { x: point.x, y: point.y };
    });
  } catch {
    return [];
  }
};

const attachImage = (node: Container, source: string, width: number, height: number): void => {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.onload = () => {
    if (node.destroyed) return;
    const sprite = new Sprite(Texture.from(image));
    sprite.width = width;
    sprite.height = height;
    sprite.anchor.set(0);
    node.addChild(sprite);
  };
  image.onerror = () => {
    if (node.destroyed) return;
    const box = new Graphics().rect(0, 0, width, height).fill({ color: 0x334155, alpha: 0.4 });
    node.addChild(box);
  };
  image.src = source;
};

const colorOf = (entity: Entity): string => {
  if (entity.style.stroke) return entity.style.stroke;
  if (entity.style.tone) return DESIGN_TOKENS[entity.style.tone as DesignTone]?.color ?? "#38bdf8";
  return "#38bdf8";
};

interface Target {
  node: Container;
  proxy: {
    x: number;
    y: number;
    rotation: number;
    scaleX: number;
    scaleY: number;
    opacity: number;
  };
  base: Target["proxy"];
}

const proxyOf = (entity: Entity): Target["proxy"] => ({
  x: entity.transform.x,
  y: entity.transform.y,
  rotation: entity.transform.rotation,
  scaleX: entity.transform.scaleX,
  scaleY: entity.transform.scaleY,
  opacity: entity.style.opacity ?? 1,
});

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

/** WebGL stage for particle-heavy or high-count scenes. */
export class PixiStage implements Stage {
  readonly kind = "pixi" as const;
  private app: Application | null = null;
  private container: HTMLElement | null = null;
  private scene = new Container();
  private world: World | null = null;
  private pending: World | null = null;
  private master: gsap.core.Timeline | null = null;
  private readonly targets = new Map<string, Target>();
  private readonly clock = new PlaybackClock();
  private readonly unsubscribe: () => void;

  constructor() {
    this.unsubscribe = this.clock.onTick((timeMs) => {
      this.master?.seek(timeMs / 1000);
    });
  }

  mount(container: HTMLElement): void {
    this.container = container;
    void this.init().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      container.textContent = `No se pudo iniciar WebGL: ${message}`;
    });
  }

  private async init(): Promise<void> {
    if (this.app || !this.container) return;
    const app = new Application();
    await app.init({
      resizeTo: this.container,
      background: 0x0b1220,
      antialias: true,
    });
    this.container.appendChild(app.canvas);
    app.stage.addChild(this.scene);
    this.app = app;
    if (this.pending) {
      const world = this.pending;
      this.pending = null;
      this.render(world);
    }
  }

  render(world: World): void {
    this.world = world;
    this.clock.setLoop(world.timeline.loop ?? false);
    this.clock.setDuration(Math.max(world.timeline.durationMs, worldDurationMs(world)));
    if (!this.app) {
      this.pending = world;
      return;
    }
    const previous = this.clock.timeMs();
    this.master?.kill();
    this.scene.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.targets.clear();
    this.scene.position.set(0, 0);
    this.scene.scale.set(1);

    const layerNames = [...world.layers];
    for (const entity of Object.values(world.entities)) {
      if (!layerNames.includes(entity.layer)) layerNames.push(entity.layer);
    }
    const layers = new Map<string, Container>();
    for (const name of layerNames) {
      const layer = new Container();
      layer.label = name;
      this.scene.addChild(layer);
      layers.set(name, layer);
    }

    const entities = Object.values(world.entities);
    const ids = new Set(entities.map((entity) => entity.id));
    const roots = entities.filter((entity) => !entity.parentId || !ids.has(entity.parentId));
    const visited = new Set<string>();
    for (const entity of roots) {
      const layer = layers.get(entity.layer) ?? layers.values().next().value;
      if (layer) this.renderEntity(entity, layer, world, visited);
    }
    for (const entity of entities) {
      if (visited.has(entity.id)) continue;
      const layer = layers.get(entity.layer) ?? layers.values().next().value;
      if (layer) this.renderEntity(entity, layer, world, visited);
    }

    const master = gsap.timeline({ paused: true });
    for (const entity of Object.values(world.entities)) {
      this.addAnimations(entity, master, this.targets.get(entity.id), world);
      for (const part of Object.values(entity.parts ?? {})) {
        const target = this.targets.get(`${entity.id}::part:${part.meta?.role ?? part.id}`) ?? this.targets.get(part.id);
        this.addAnimations(part, master, target, world);
      }
    }
    this.buildCamera(world, master);
    master.seek(previous / 1000);
    this.master = master;
    this.clock.seek(Math.min(previous, this.clock.durationMs()));
  }

  private renderEntity(
    entity: Entity,
    parent: Container,
    world: World,
    visited: Set<string>,
  ): void {
    if (visited.has(entity.id)) return;
    visited.add(entity.id);
    const node = new Container();
    node.label = entity.id;
    parent.addChild(node);
    const target: Target = { node, proxy: proxyOf(entity), base: proxyOf(entity) };
    this.targets.set(entity.id, target);
    this.apply(target);
    this.draw(entity, node);

    for (const [partKey, part] of Object.entries(entity.parts ?? {})) {
      const partNode = new Container();
      partNode.label = partKey;
      node.addChild(partNode);
      const partTarget: Target = { node: partNode, proxy: proxyOf(part), base: proxyOf(part) };
      this.targets.set(`${entity.id}::part:${partKey}`, partTarget);
      if (part.id) this.targets.set(part.id, partTarget);
      this.apply(partTarget);
      this.draw(part, partNode);
    }

    for (const child of Object.values(world.entities)) {
      if (child.parentId === entity.id) this.renderEntity(child, node, world, visited);
    }
  }

  private draw(entity: Entity, node: Container): void {
    const geometry = entity.geometry;
    if (!geometry) return;
    const stroke = toColor(colorOf(entity));
    const fill = toColor(entity.style.fill, geometry.type === "text" ? stroke : 0x1e293b);
    const width = entity.style.strokeWidth ?? 2;
    const graphics = new Graphics();
    switch (geometry.type) {
      case "rect":
        graphics
          .rect(
            -geometry.w * (entity.transform.anchorX ?? 0),
            -geometry.h * (entity.transform.anchorY ?? 0),
            geometry.w,
            geometry.h,
          )
          .fill(fill)
          .stroke({ width, color: stroke });
        break;
      case "ellipse":
        graphics.ellipse(0, 0, geometry.rx, geometry.ry).fill(fill).stroke({ width, color: stroke });
        break;
      case "line":
        graphics
          .moveTo(geometry.from.x, geometry.from.y)
          .lineTo(geometry.to.x, geometry.to.y)
          .stroke({ width, color: stroke });
        break;
      case "polyline": {
        const [first, ...rest] = geometry.points;
        if (first) {
          graphics.moveTo(first.x, first.y);
          for (const point of rest) graphics.lineTo(point.x, point.y);
          if (geometry.closed) graphics.closePath();
          graphics.fill(geometry.closed ? fill : { color: 0x000000, alpha: 0 });
          graphics.stroke({ width, color: stroke });
        }
        break;
      }
      case "path": {
        const points = sampleSvgPath(geometry.d);
        if (points.length >= 2) {
          graphics.moveTo(points[0]!.x, points[0]!.y);
          for (const point of points.slice(1)) graphics.lineTo(point.x, point.y);
          if (/Z/i.test(geometry.d)) graphics.closePath();
          if (entity.style.fill) graphics.fill(toColor(entity.style.fill));
          graphics.stroke({ width, color: stroke });
        } else {
          graphics.circle(0, 0, 6).fill(stroke);
        }
        break;
      }
      case "particle": {
        const count = Math.min(geometry.count, 200);
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2;
          graphics.circle(Math.cos(angle) * geometry.spread, Math.sin(angle) * geometry.spread, 2).fill(stroke);
        }
        break;
      }
      case "text": {
        const align = geometry.align === "center" ? "center" : geometry.align === "right" ? "right" : "left";
        const label = new Text({
          text: geometry.text,
          style: {
            fill: toColor(entity.style.fill, stroke),
            fontSize: geometry.fontSize,
            fontFamily: geometry.fontFamily ?? "system-ui, sans-serif",
            align,
          },
        });
        label.anchor.set(align === "center" ? 0.5 : align === "right" ? 1 : 0, 0);
        node.addChild(label);
        return;
      }
      case "image":
        attachImage(node, geometry.url, 160, 100);
        return;
      case "svg": {
        const encoded = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(geometry.markup)))}`;
        attachImage(node, encoded, 160, 100);
        return;
      }
    }
    node.addChild(graphics);
  }

  private apply(target: Target): void {
    target.node.position.set(target.proxy.x, target.proxy.y);
    target.node.rotation = (target.proxy.rotation * Math.PI) / 180;
    target.node.scale.set(target.proxy.scaleX, target.proxy.scaleY);
    target.node.alpha = target.proxy.opacity;
  }

  private addAnimations(
    entity: Entity,
    master: gsap.core.Timeline,
    target: Target | undefined,
    world: World,
  ): void {
    if (!target) return;
    for (const animation of entity.meta?.animations ?? []) {
      this.addAnimation(animation, target, master, world);
    }
  }

  private addAnimation(
    animation: Animation,
    target: Target,
    master: gsap.core.Timeline,
    world: World,
  ): void {
    const property = animation.property;
    const keyframes = [...animation.keyframes].sort((a, b) => a.t - b.t);
    if (keyframes.length === 0) return;
    const base = target.base[property];
    if (keyframes[0]!.t > 0) keyframes.unshift({ t: 0, value: base });
    const durationMs = Math.max(animation.durationMs, keyframes.at(-1)?.t ?? 0, 1);
    const lessonDuration = Math.max(world.timeline.durationMs, worldDurationMs(world));
    const repeats = animation.loop
      ? Math.min(20, Math.max(0, Math.ceil(Math.max(0, lessonDuration - animation.startMs) / durationMs) - 1))
      : 0;
    const timeline = repeats > 0 ? gsap.timeline({ repeat: repeats }) : master;
    const offset = repeats > 0 ? 0 : animation.startMs / 1000;
    timeline.set(target.proxy, { [property]: base }, offset);
    let previous = 0;
    for (const keyframe of keyframes) {
      timeline.to(
        target.proxy,
        {
          [property]: keyframe.value,
          duration: Math.max(0.001, (keyframe.t - previous) / 1000),
          ease: easeFor(keyframe.easing),
          onUpdate: () => this.apply(target),
        },
        offset + previous / 1000,
      );
      previous = keyframe.t;
    }
    if (repeats > 0) master.add(timeline, animation.startMs / 1000);
  }

  private buildCamera(world: World, master: gsap.core.Timeline): void {
    const cues = [...world.cameraCues].sort((a, b) => a.atMs - b.atMs);
    const proxy = {
      x: cues.length > 0 ? world.viewport.width / 2 : world.camera.x,
      y: cues.length > 0 ? world.viewport.height / 2 : world.camera.y,
      zoom: cues.length > 0 ? 1 : world.camera.zoom,
      rotation: cues.length > 0 ? 0 : world.camera.rotation,
    };
    const apply = () => {
      const width = world.viewport.width / proxy.zoom;
      const height = world.viewport.height / proxy.zoom;
      this.scene.scale.set(proxy.zoom);
      this.scene.position.set(
        world.viewport.width / 2 - proxy.x * proxy.zoom,
        world.viewport.height / 2 - proxy.y * proxy.zoom,
      );
      this.scene.rotation = (proxy.rotation * Math.PI) / 180;
      this.scene.pivot.set(0, 0);
      void width;
      void height;
    };
    apply();
    for (const cue of cues) {
      const at = cue.atMs / 1000;
      if (cue.durationMs > 0) {
        master.to(
          proxy,
          {
            x: cue.x,
            y: cue.y,
            zoom: cue.zoom,
            rotation: cue.rotation,
            duration: cue.durationMs / 1000,
            ease: "power2.inOut",
            onUpdate: apply,
          },
          at,
        );
      } else {
        master.set(proxy, { x: cue.x, y: cue.y, zoom: cue.zoom, rotation: cue.rotation }, at);
        master.call(apply, undefined, at);
      }
    }
  }

  play(): void {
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
    this.pending = null;
    this.scene.removeChildren().forEach((child) => child.destroy({ children: true }));
  }

  async capture(): Promise<string> {
    if (!this.app) return "";
    return this.app.canvas.toDataURL("image/png");
  }

  destroy(): void {
    this.unsubscribe();
    this.clock.destroy();
    this.master?.kill();
    this.master = null;
    this.clear();
    const canvas = this.app?.canvas;
    this.app?.destroy(true, { children: true });
    canvas?.remove();
    this.container?.replaceChildren();
    this.app = null;
    this.container = null;
  }
}
