import { Application, Container, Graphics, Text } from "pixi.js";
import type { World } from "@junxef/shared";
import type { Stage } from "./stage";

const toColor = (value: string | undefined, fallback = 0xffffff): number => {
  if (!value?.startsWith("#")) return fallback;
  return Number.parseInt(value.slice(1), 16);
};

/** WebGL stage for particle-heavy or high-count scenes. */
export class PixiStage implements Stage {
  readonly kind = "pixi" as const;
  private app: Application | null = null;
  private container: HTMLElement | null = null;
  private scene = new Container();
  private pending: World | null = null;

  mount(container: HTMLElement): void {
    this.container = container;
    void this.init();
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
    if (!this.app) {
      this.pending = world;
      return;
    }
    this.scene.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.scene.position.set(world.viewport.width / 2 - world.camera.x * world.camera.zoom, world.viewport.height / 2 - world.camera.y * world.camera.zoom);
    this.scene.scale.set(world.camera.zoom);

    for (const entity of Object.values(world.entities)) {
      if (entity.parentId || !entity.geometry) continue;
      const graphics = new Graphics();
      const fill = toColor(entity.style.fill, 0x1e293b);
      const stroke = toColor(entity.style.stroke, 0x38bdf8);
      const geometry = entity.geometry;
      if (geometry.type === "rect") {
        graphics.rect(0, 0, geometry.w, geometry.h).fill(fill).stroke({ width: 2, color: stroke });
      } else if (geometry.type === "ellipse") {
        graphics.ellipse(0, 0, geometry.rx, geometry.ry).fill(fill).stroke({ width: 2, color: stroke });
      } else if (geometry.type === "line") {
        graphics.moveTo(geometry.from.x, geometry.from.y).lineTo(geometry.to.x, geometry.to.y).stroke({ width: 2, color: stroke });
      } else if (geometry.type === "path") {
        graphics.circle(0, 0, 6).fill(stroke);
      } else if (geometry.type === "particle") {
        for (let i = 0; i < Math.min(geometry.count, 200); i++) {
          const angle = (i / Math.min(geometry.count, 200)) * Math.PI * 2;
          graphics.circle(Math.cos(angle) * geometry.spread, Math.sin(angle) * geometry.spread, 2).fill(stroke);
        }
      }
      graphics.position.set(entity.transform.x, entity.transform.y);
      this.scene.addChild(graphics);
      if (geometry.type === "text") {
        const text = new Text({ text: geometry.text, style: { fill: stroke, fontSize: geometry.fontSize } });
        text.position.set(entity.transform.x, entity.transform.y);
        this.scene.addChild(text);
      }
    }
  }

  setRate(): void {
    // Pixi render is driven by world state; rate is applied by the audio/timeline layer.
  }

  async capture(): Promise<string> {
    if (!this.app) return "";
    return this.app.canvas.toDataURL("image/png");
  }

  destroy(): void {
    this.scene.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.app?.destroy(true, { children: true });
    this.app = null;
    this.pending = null;
  }
}
