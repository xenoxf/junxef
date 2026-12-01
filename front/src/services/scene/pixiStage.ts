import { Application, Container, FederatedPointerEvent, Graphics, Rectangle, Sprite, Text, Texture } from "pixi.js";
import gsap from "gsap";
import {
  APP_THEME,
  DESIGN_TOKENS,
  worldDurationMs,
  type Animation,
  type DesignTone,
  type Entity,
  type World,
} from "@junxef/shared";
import type { Stage, StageInteraction } from "./stage";
import { SvgStage, sanitizeSvgMarkup } from "./svgStage";
import { PlaybackClock, prefersReducedMotion } from "./playbackClock";
import { sceneBackground } from "./sceneBackground";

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

interface SampledPath {
  points: Array<{ x: number; y: number }>;
  closed: boolean;
}

const sampleSvgPath = (d: string, steps = 240): SampledPath[] => {
  if (typeof document === "undefined") return [];
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  try {
    const length = path.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) return [];
    const count = Math.min(600, Math.max(8, Math.round(steps)));
    const points = Array.from({ length: count + 1 }, (_, index) => {
      const point = path.getPointAtLength((length * index) / count);
      return { x: point.x, y: point.y };
    });
    const gap = Math.max(6, (length / count) * 3);
    const runs: Array<Array<{ x: number; y: number }>> = [];
    for (const point of points) {
      const current = runs.at(-1);
      const previous = current?.at(-1);
      if (!current || !previous || Math.hypot(point.x - previous.x, point.y - previous.y) > gap) {
        runs.push([point]);
      } else {
        current.push(point);
      }
    }
    return runs
      .filter((run) => run.length >= 2)
      .map((run) => {
        const first = run[0]!;
        const last = run.at(-1)!;
        return { points: run, closed: Math.hypot(last.x - first.x, last.y - first.y) <= gap };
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
    const box = new Graphics().rect(0, 0, width, height).fill({ color: toColor(APP_THEME.line), alpha: 0.4 });
    node.addChild(box);
  };
  image.src = source;
};

const colorOf = (entity: Entity): string => {
  if (entity.style.stroke) return entity.style.stroke;
  if (entity.style.tone) return DESIGN_TOKENS[entity.style.tone as DesignTone]?.color ?? DESIGN_TOKENS.primary.color;
  return DESIGN_TOKENS.primary.color;
};

const isNoPaint = (value: string | undefined): boolean =>
  value === undefined || value === "none" || value === "transparent" || value === "";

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

interface Camera {
  x: number;
  y: number;
  zoom: number;
  rotation: number;
}

export class PixiStage implements Stage {
  readonly kind = "pixi" as const;
  private app: Application | null = null;
  private container: HTMLElement | null = null;
  private scene = new Container();
  private world: World | null = null;
  private pending: World | null = null;
  private master: gsap.core.Timeline | null = null;
  private readonly targets = new Map<string, Target>();
  private readonly clock: PlaybackClock;
  private readonly ownsClock: boolean;
  private readonly unsubscribe: () => void;
  private readonly camera: Camera = { x: 0, y: 0, zoom: 1, rotation: 0 };
  private interaction: StageInteraction | null = null;
  private selectedId: string | null = null;
  private drag: { id: string; startX: number; startY: number; originX: number; originY: number } | null = null;
  private pan: { startX: number; startY: number; cameraX: number; cameraY: number } | null = null;
  private lastTap: { id: string; at: number } | null = null;
  private domEventsAttached = false;
  private fallback: SvgStage | null = null;

  constructor(clock?: PlaybackClock) {
    this.clock = clock ?? new PlaybackClock();
    this.ownsClock = !clock;
    this.unsubscribe = this.clock.onTick((timeMs) => {
      if (!this.fallback) this.master?.seek(timeMs / 1000);
    });
  }

  get degraded(): boolean {
    return this.fallback !== null;
  }

  setInteraction(handlers: StageInteraction): void {
    this.interaction = handlers;
    this.fallback?.setInteraction(handlers);
  }

  clearSelection(): void {
    if (this.fallback) {
      this.fallback.clearSelection();
      return;
    }
    this.select(null);
  }

  mount(container: HTMLElement): void {
    this.container = container;
    if (this.fallback) {
      this.fallback.mount(container);
      return;
    }
    void this.init().catch((error: unknown) => {
      logFallback(error);
      this.activateFallback();
    });
  }

  private activateFallback(): void {
    if (this.fallback || !this.container) return;
    const fallback = new SvgStage(this.clock);
    this.fallback = fallback;
    if (this.interaction) fallback.setInteraction(this.interaction);
    if (this.app) {
      this.detachDomEvents();
      this.app.destroy(true, { children: true });
      this.app = null;
    }
    fallback.mount(this.container);
    const world = this.world ?? this.pending;
    if (world) {
      const time = this.clock.timeMs();
      const playing = this.clock.isPlaying();
      fallback.render(world);
      fallback.seek(time);
      if (playing) fallback.play();
      else fallback.pause();
    }
    this.pending = null;
  }

  private async init(): Promise<void> {
    if (this.app || !this.container || this.fallback) return;
    const app = new Application();
    await app.init({
      resizeTo: this.container,
      background: sceneBackground(this.world?.viewport.background),
      antialias: true,
      preserveDrawingBuffer: true,
      preference: "webgl",
    });
    if (!this.container || this.fallback) {
      app.destroy(true, { children: true });
      return;
    }
    this.container.appendChild(app.canvas);
    app.stage.addChild(this.scene);
    this.app = app;
    this.attachDomEvents(app.canvas as HTMLCanvasElement);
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
    if (this.fallback) {
      this.fallback.render(world);
      return;
    }
    if (!this.app) {
      this.pending = world;
      return;
    }
    const previous = this.clock.timeMs();
    const previousSelection = this.selectedId;
    this.master?.kill();
    this.scene.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.targets.clear();
    this.drag = null;
    this.pan = null;
    this.scene.position.set(0, 0);
    this.scene.scale.set(1);
    this.scene.rotation = 0;
    this.scene.pivot.set(0, 0);
    this.app.renderer.background.color = sceneBackground(world.viewport.background);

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
      for (const animation of entity.meta?.animations ?? []) {
        const key = animation.part
          ? this.partTargetKey(entity.id, animation.part) ?? entity.id
          : entity.id;
        const target = this.targets.get(key);
        if (target) this.addAnimation(animation, target, master, world);
      }
      for (const [partKey, part] of Object.entries(entity.parts ?? {})) {
        for (const animation of part.meta?.animations ?? []) {
          const key = this.partTargetKey(
            entity.id,
            animation.part ?? partKey ?? part.meta?.role ?? part.id,
          ) ?? (part.id && this.targets.has(part.id) ? part.id : null);
          const target = key ? this.targets.get(key) : undefined;
          if (target) this.addAnimation(animation, target, master, world);
        }
      }
    }
    this.buildCamera(world, master);
    master.seek(previous / 1000);
    this.master = master;
    this.clock.seek(Math.min(previous, this.clock.durationMs()));
    this.select(previousSelection);
  }

  private partTargetKey(ownerId: string, name: string | undefined): string | null {
    if (!name) return null;
    const direct = `${ownerId}::part:${name}`;
    if (this.targets.has(direct)) return direct;
    if (this.targets.has(name)) return name;
    return null;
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
    node.eventMode = "static";
    node.cursor = "pointer";
    node.on("pointerdown", (event: FederatedPointerEvent) => this.onEntityPointerDown(event, entity.id));
    parent.addChild(node);
    const target: Target = { node, proxy: proxyOf(entity), base: proxyOf(entity) };
    this.targets.set(entity.id, target);
    this.apply(target);
    this.draw(entity, node);
    this.setHitArea(node);

    for (const [partKey, part] of Object.entries(entity.parts ?? {})) {
      const partNode = new Container();
      partNode.label = partKey;
      partNode.eventMode = "static";
      partNode.cursor = "pointer";
      partNode.on("pointerdown", (event: FederatedPointerEvent) => this.onEntityPointerDown(event, entity.id));
      node.addChild(partNode);
      const partTarget: Target = { node: partNode, proxy: proxyOf(part), base: proxyOf(part) };
      this.targets.set(`${entity.id}::part:${partKey}`, partTarget);
      if (part.id) this.targets.set(part.id, partTarget);
      this.apply(partTarget);
      this.draw(part, partNode);
      this.setHitArea(partNode);
    }

    for (const child of Object.values(world.entities)) {
      if (child.parentId === entity.id) this.renderEntity(child, node, world, visited);
    }
  }

  private setHitArea(node: Container): void {
    const bounds = node.getLocalBounds();
    const width = Math.max(24, bounds.width);
    const height = Math.max(24, bounds.height);
    node.hitArea = new Rectangle(
      bounds.width > 0 ? bounds.x : -width / 2,
      bounds.height > 0 ? bounds.y : -height / 2,
      width,
      height,
    );
  }

  private draw(entity: Entity, node: Container): void {
    const geometry = entity.geometry;
    if (!geometry) return;
    const strokeSource = entity.style.stroke ?? colorOf(entity);
    const stroke = isNoPaint(strokeSource) ? null : toColor(strokeSource);
    const fillSource = entity.style.fill;
    const fill = fillSource === undefined
      ? geometry.type === "text"
        ? stroke
        : 0x1e293b
      : isNoPaint(fillSource)
        ? null
        : toColor(fillSource);
    const width = entity.style.strokeWidth ?? 2;
    const graphics = new Graphics();
    switch (geometry.type) {
      case "rect":
        graphics.rect(
          -geometry.w * (entity.transform.anchorX ?? 0),
          -geometry.h * (entity.transform.anchorY ?? 0),
          geometry.w,
          geometry.h,
        );
        if (fill !== null) graphics.fill(fill);
        if (stroke !== null) graphics.stroke({ width, color: stroke, cap: "round", join: "round" });
        break;
      case "ellipse":
        graphics.ellipse(0, 0, geometry.rx, geometry.ry);
        if (fill !== null) graphics.fill(fill);
        if (stroke !== null) graphics.stroke({ width, color: stroke, cap: "round", join: "round" });
        break;
      case "line":
        graphics.moveTo(geometry.from.x, geometry.from.y).lineTo(geometry.to.x, geometry.to.y);
        if (stroke !== null) graphics.stroke({ width, color: stroke, cap: "round" });
        break;
      case "polyline": {
        const [first, ...rest] = geometry.points;
        if (first) {
          graphics.moveTo(first.x, first.y);
          for (const point of rest) graphics.lineTo(point.x, point.y);
          if (geometry.closed) graphics.closePath();
          if (geometry.closed && fill !== null) graphics.fill(fill);
          if (stroke !== null) graphics.stroke({ width, color: stroke, cap: "round", join: "round" });
        }
        break;
      }
      case "path": {
        const sampled = sampleSvgPath(geometry.d).filter((path) => path.points.length >= 2);
        if (sampled.length > 0) {
          for (const path of sampled) {
            graphics.moveTo(path.points[0]!.x, path.points[0]!.y);
            for (const point of path.points.slice(1)) graphics.lineTo(point.x, point.y);
            if (path.closed) graphics.closePath();
          }
          if (entity.style.fill && fill !== null) graphics.fill(fill);
          if (stroke !== null) graphics.stroke({ width, color: stroke, cap: "round", join: "round" });
        } else if (stroke !== null) {
          graphics.circle(0, 0, 6).fill(stroke);
        }
        break;
      }
      case "particle": {
        const count = Math.min(geometry.count, 200);
        if (stroke !== null) {
          for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2;
            graphics.circle(Math.cos(angle) * geometry.spread, Math.sin(angle) * geometry.spread, 2).fill(stroke);
          }
        }
        break;
      }
      case "text": {
        const align = geometry.align === "center" ? "center" : geometry.align === "right" ? "right" : "left";
        const label = new Text({
          text: geometry.text,
          style: {
            fill: fill ?? stroke ?? 0,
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
        const clean = sanitizeSvgMarkup(geometry.markup);
        if (!clean) return;
        graphics.svg(clean);
        break;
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
    if (prefersReducedMotion()) {
      const last = keyframes.at(-1)!;
      target.proxy[property] = last.value;
      this.apply(target);
      return;
    }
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
    const proxy: Camera = {
      x: cues.length > 0 ? world.viewport.width / 2 : world.camera.x,
      y: cues.length > 0 ? world.viewport.height / 2 : world.camera.y,
      zoom: cues.length > 0 ? 1 : world.camera.zoom,
      rotation: cues.length > 0 ? 0 : world.camera.rotation,
    };
    const apply = (): void => {
      this.camera.x = proxy.x;
      this.camera.y = proxy.y;
      this.camera.zoom = proxy.zoom;
      this.camera.rotation = proxy.rotation;
      this.scene.scale.set(proxy.zoom);
      this.scene.position.set(
        world.viewport.width / 2 - proxy.x * proxy.zoom,
        world.viewport.height / 2 - proxy.y * proxy.zoom,
      );
      this.scene.rotation = (proxy.rotation * Math.PI) / 180;
      this.scene.pivot.set(0, 0);
    };
    if (prefersReducedMotion() && cues.length > 0) {
      const final = cues.at(-1)!;
      proxy.x = final.x;
      proxy.y = final.y;
      proxy.zoom = final.zoom;
      proxy.rotation = final.rotation;
      apply();
      return;
    }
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

  private select(id: string | null): void {
    this.selectedId = id;
    for (const [key, target] of this.targets) {
      if (key.includes("::part:")) continue;
      target.node.tint = key === id ? 0xffd166 : 0xffffff;
    }
    this.interaction?.onSelect?.(id);
  }

  private readonly onEntityPointerDown = (event: FederatedPointerEvent, id: string): void => {
    event.stopPropagation();
    const entity = this.world?.entities[id];
    if (!entity) return;
    this.select(id);
    this.drag = {
      id,
      startX: event.global.x,
      startY: event.global.y,
      originX: entity.transform.x,
      originY: entity.transform.y,
    };
    const now = performance.now();
    if (this.lastTap?.id === id && now - this.lastTap.at < 350) {
      this.lastTap = null;
      this.interaction?.onExplain?.(id);
    } else {
      this.lastTap = { id, at: now };
    }
  };

  private unrotate(dx: number, dy: number): { x: number; y: number } {
    const radians = (-this.camera.rotation * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  }

  private domCanvas(): HTMLCanvasElement | null {
    return (this.app?.canvas as HTMLCanvasElement | undefined) ?? null;
  }

  private attachDomEvents(canvas: HTMLCanvasElement): void {
    if (this.domEventsAttached) return;
    canvas.addEventListener("pointerdown", this.onCanvasPointerDown);
    canvas.addEventListener("pointermove", this.onCanvasPointerMove);
    canvas.addEventListener("pointerup", this.onCanvasPointerUp);
    canvas.addEventListener("pointercancel", this.onCanvasPointerUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("webglcontextlost", this.onContextLost);
    this.domEventsAttached = true;
  }

  private detachDomEvents(): void {
    const canvas = this.domCanvas();
    if (canvas && this.domEventsAttached) {
      canvas.removeEventListener("pointerdown", this.onCanvasPointerDown);
      canvas.removeEventListener("pointermove", this.onCanvasPointerMove);
      canvas.removeEventListener("pointerup", this.onCanvasPointerUp);
      canvas.removeEventListener("pointercancel", this.onCanvasPointerUp);
      canvas.removeEventListener("wheel", this.onWheel);
      canvas.removeEventListener("webglcontextlost", this.onContextLost);
    }
    this.domEventsAttached = false;
  }

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    logFallback(new Error("contexto WebGL perdido"));
    this.activateFallback();
  };

  private readonly onCanvasPointerDown = (event: PointerEvent): void => {
    if (this.drag) return;
    this.select(null);
    if (!this.interaction?.onCamera) return;
    this.pan = {
      startX: event.clientX,
      startY: event.clientY,
      cameraX: this.camera.x,
      cameraY: this.camera.y,
    };
  };

  private readonly onCanvasPointerMove = (event: PointerEvent): void => {
    const zoom = this.camera.zoom || 1;
    if (this.drag) {
      const delta = this.unrotate((event.clientX - this.drag.startX) / zoom, (event.clientY - this.drag.startY) / zoom);
      this.interaction?.onMove?.(
        this.drag.id,
        this.drag.originX + delta.x,
        this.drag.originY + delta.y,
      );
      return;
    }
    if (!this.pan || !this.interaction?.onCamera) return;
    const delta = this.unrotate((event.clientX - this.pan.startX) / zoom, (event.clientY - this.pan.startY) / zoom);
    this.interaction.onCamera(this.pan.cameraX - delta.x, this.pan.cameraY - delta.y, zoom);
  };

  private readonly onCanvasPointerUp = (): void => {
    this.drag = null;
    this.pan = null;
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (!this.interaction?.onCamera) return;
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    const zoom = Math.min(4, Math.max(0.3, this.camera.zoom * factor));
    this.interaction.onCamera(this.camera.x, this.camera.y, zoom);
  };

  play(): void {
    if (this.fallback) return this.fallback.play();
    this.clock.play();
  }

  pause(): void {
    if (this.fallback) return this.fallback.pause();
    this.clock.pause();
  }

  seek(timeMs: number): void {
    if (this.fallback) return this.fallback.seek(timeMs);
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
    this.fallback?.setRate(rate);
  }

  clear(): void {
    this.clock.pause();
    this.clock.seek(0);
    this.master?.kill();
    this.master = null;
    this.targets.clear();
    this.world = null;
    this.pending = null;
    this.drag = null;
    this.pan = null;
    this.selectedId = null;
    if (this.fallback) {
      this.fallback.clear();
      return;
    }
    this.scene.removeChildren().forEach((child) => child.destroy({ children: true }));
  }

  async capture(): Promise<string> {
    if (this.fallback) return this.fallback.capture();
    const canvas = this.domCanvas();
    if (!this.app || !canvas) return "";
    this.app.render();
    return canvas.toDataURL("image/png");
  }

  destroy(): void {
    this.unsubscribe();
    if (this.fallback) {
      this.fallback.destroy();
      this.fallback = null;
    } else {
      this.master?.kill();
      this.master = null;
      this.targets.clear();
      this.detachDomEvents();
      const canvas = this.domCanvas();
      this.app?.destroy(true, { children: true });
      canvas?.remove();
      this.app = null;
    }
    if (this.ownsClock) this.clock.destroy();
    this.container?.replaceChildren();
    this.container = null;
  }
}

function logFallback(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[junxef] stage · WebGL no disponible, se usa SVG: ${message}`);
}
