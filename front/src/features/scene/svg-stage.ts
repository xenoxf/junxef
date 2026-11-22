import gsap from "gsap";
import {
  DESIGN_TOKENS,
  type DesignTone,
  type Entity,
  type World,
} from "@junxef/shared";
import type { Stage } from "./stage";

const SVG_NS = "http://www.w3.org/2000/svg";

interface RenderedEntity {
  group: SVGGElement;
  proxy: { x: number; y: number; rotation: number; scaleX: number; scaleY: number; opacity: number };
  signature: string;
  timeline?: gsap.core.Timeline;
}

function color(style: Entity["style"], fallback = "#e2e8f0"): string {
  if (style.fill) return style.fill;
  if (style.tone) return DESIGN_TOKENS[style.tone as DesignTone]?.color ?? fallback;
  return fallback;
}

function drawGeometry(entity: Entity): SVGElement[] {
  const geometry = entity.geometry;
  if (!geometry) return [];
  const stroke = entity.style.stroke ?? color(entity.style);
  const fill = entity.style.fill ?? "none";
  const width = entity.style.strokeWidth ?? 2;
  const nodes: SVGElement[] = [];

  switch (geometry.type) {
    case "rect": {
      const rect = document.createElementNS(SVG_NS, "rect");
      rect.setAttribute("x", "0");
      rect.setAttribute("y", "0");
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
      nodes.push(line);
      break;
    }
    case "path": {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", geometry.d);
      path.setAttribute("fill", entity.style.fill ?? "none");
      path.setAttribute("stroke", stroke);
      path.setAttribute("stroke-width", String(width));
      nodes.push(path);
      break;
    }
    case "text": {
      const text = document.createElementNS(SVG_NS, "text");
      text.textContent = geometry.text;
      text.setAttribute("font-size", String(geometry.fontSize));
      text.setAttribute("fill", color(entity.style));
      text.setAttribute("text-anchor", geometry.align ?? "start");
      text.setAttribute("font-family", geometry.fontFamily ?? "system-ui, sans-serif");
      nodes.push(text);
      break;
    }
    case "image": {
      const image = document.createElementNS(SVG_NS, "image");
      image.setAttribute("href", geometry.url);
      image.setAttribute("width", "120");
      image.setAttribute("height", "80");
      nodes.push(image);
      break;
    }
    case "particle": {
      const count = Math.min(geometry.count, 120);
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

function applyTransform(group: SVGGElement, proxy: RenderedEntity["proxy"]): void {
  group.setAttribute(
    "transform",
    `translate(${proxy.x} ${proxy.y}) rotate(${proxy.rotation}) scale(${proxy.scaleX} ${proxy.scaleY})`,
  );
  group.setAttribute("opacity", String(proxy.opacity));
}

export class SvgStage implements Stage {
  readonly kind = "svg" as const;
  private svg: SVGSVGElement | null = null;
  private container: HTMLElement | null = null;
  private readonly rendered = new Map<string, RenderedEntity>();

  mount(container: HTMLElement): void {
    this.container = container;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.style.display = "block";
    svg.style.background = "#0b1220";
    container.replaceChildren(svg);
    this.svg = svg;
  }

  render(world: World): void {
    if (!this.svg) return;
    const width = world.viewport.width / world.camera.zoom;
    const height = world.viewport.height / world.camera.zoom;
    const x = world.camera.x - width / 2;
    const y = world.camera.y - height / 2;
    this.svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
    this.svg.style.background = world.viewport.background;

    const seen = new Set<string>();
    for (const entity of Object.values(world.entities)) {
      if (entity.parentId) continue; // parts are drawn with their parent
      seen.add(entity.id);
      let entry = this.rendered.get(entity.id);
      if (!entry) {
        const group = document.createElementNS(SVG_NS, "g");
        this.svg.appendChild(group);
        entry = {
          group,
          proxy: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 },
          signature: "",
        };
        this.rendered.set(entity.id, entry);
      }
      this.drawEntity(entity, entry);
    }

    for (const [id, entry] of this.rendered) {
      if (seen.has(id)) continue;
      entry.timeline?.kill();
      entry.group.remove();
      this.rendered.delete(id);
    }
  }

  private drawEntity(entity: Entity, entry: RenderedEntity): void {
    const signature = JSON.stringify({
      geometry: entity.geometry,
      style: entity.style,
      parts: entity.parts,
      animations: entity.meta?.animations?.map((animation) => ({
        property: animation.property,
        part: animation.part,
        durationMs: animation.durationMs,
        keys: animation.keyframes,
      })),
    });
    const geometryChanged = signature !== entry.signature;
    if (geometryChanged) {
      entry.signature = signature;
      entry.group.replaceChildren();
      for (const node of drawGeometry(entity)) entry.group.appendChild(node);
      for (const part of Object.values(entity.parts ?? {})) {
        const partGroup = document.createElementNS(SVG_NS, "g");
        for (const node of drawGeometry(part)) partGroup.appendChild(node);
        applyTransform(partGroup, {
          x: part.transform.x,
          y: part.transform.y,
          rotation: part.transform.rotation,
          scaleX: part.transform.scaleX,
          scaleY: part.transform.scaleY,
          opacity: part.style.opacity ?? 1,
        });
        entry.group.appendChild(partGroup);
      }
      entry.timeline?.kill();
      const animations = entity.meta?.animations ?? [];
      if (animations.length > 0) {
        const timeline = gsap.timeline();
        for (const animation of animations) {
          let previous = 0;
          for (const keyframe of animation.keyframes) {
            const duration = Math.max(0.001, (keyframe.t - previous) / 1000);
            timeline.to(
              entry.proxy,
              {
                [animation.property]: keyframe.value,
                duration,
                ease: keyframe.easing?.includes("out") ? "power2.out" : "power1.inOut",
                onUpdate: () => applyTransform(entry.group, entry.proxy),
              },
              previous / 1000,
            );
            previous = keyframe.t;
          }
        }
        timeline.pause();
        timeline.play();
        entry.timeline = timeline;
      }
    }
    entry.proxy.x = entity.transform.x;
    entry.proxy.y = entity.transform.y;
    entry.proxy.rotation = entity.transform.rotation;
    entry.proxy.scaleX = entity.transform.scaleX;
    entry.proxy.scaleY = entity.transform.scaleY;
    entry.proxy.opacity = entity.style.opacity ?? 1;
    applyTransform(entry.group, entry.proxy);
  }

  setRate(rate: number): void {
    gsap.globalTimeline.timeScale(rate);
  }

  async capture(): Promise<string> {
    if (!this.svg) return "";
    const markup = new XMLSerializer().serializeToString(this.svg);
    return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(markup)))}`;
  }

  destroy(): void {
    for (const entry of this.rendered.values()) entry.timeline?.kill();
    this.rendered.clear();
    this.container?.replaceChildren();
    this.svg = null;
  }
}
