import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ComponentNameSchema, type ComponentName } from "@junxef/shared";
import { ComponentRegistry } from "./component-registry";

@Controller("components")
export class ComponentsController {
  constructor(private readonly registry: ComponentRegistry) {}

  @Get()
  list(
    @Query("query") query?: string,
    @Query("format") format?: "concise" | "detailed",
  ): unknown[] {
    return this.registry.list(query, format === "detailed" ? "detailed" : "concise");
  }

  @Get(":name")
  describe(@Param("name") name: string): unknown {
    const parsed = ComponentNameSchema.safeParse(name);
    if (!parsed.success) return { error: "UNKNOWN_COMPONENT" };
    return this.registry.describe(parsed.data as ComponentName);
  }

  @Post("preview")
  preview(
    @Body() body: { name: string; props: Record<string, unknown>; at: { x: number; y: number } },
  ): unknown {
    const parsed = ComponentNameSchema.safeParse(body?.name);
    if (!parsed.success) return { error: "UNKNOWN_COMPONENT" };
    const id = `preview_${parsed.data}`;
    return this.registry.instantiate(
      parsed.data as ComponentName,
      (body.props ?? {}) as Record<string, never>,
      body.at ?? { x: 0, y: 0 },
      id,
    );
  }
}
