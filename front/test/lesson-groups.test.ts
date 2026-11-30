import { describe, expect, it } from "vitest";
import { groupLessons } from "../src/components/sidebar/lesson-groups";
import type { Conversation } from "../src/types/conversation";

const now = new Date(2026, 10, 29, 15, 0);

function at(daysAgo: number): string {
  return new Date(2026, 10, 29 - daysAgo, 12).toISOString();
}

function lesson(id: string, daysAgo: number): Conversation {
  return {
    id,
    userId: "usr-1",
    worldId: "wld-1",
    createdAt: at(daysAgo),
  };
}

describe("groupLessons", () => {
  it("groups the history into a chronological index and omits empty groups", () => {
    const groups = groupLessons(
      [lesson("a", 0), lesson("b", 1), lesson("c", 3), lesson("d", 30)],
      now,
    );

    expect(groups.map((group) => group.label)).toEqual(["Hoy", "Ayer", "Esta semana", "Anteriores"]);
    expect(groups.map((group) => group.lessons.map((item) => item.id))).toEqual([
      ["a"], ["b"], ["c"], ["d"],
    ]);
  });

  it("sorts by activity, not by creation date", () => {
    const updated = { ...lesson("a", 20), updatedAt: at(0) };
    const groups = groupLessons([updated, lesson("b", 2)], now);

    expect(groups[0]?.label).toBe("Hoy");
    expect(groups[1]?.label).toBe("Esta semana");
  });

  it("keeps undated lessons close at hand", () => {
    const groups = groupLessons([{ ...lesson("a", 0), createdAt: "not-a-date" }], now);
    expect(groups[0]?.label).toBe("Hoy");
  });

  it("returns an empty index for an empty history", () => {
    expect(groupLessons([], now)).toEqual([]);
  });
});
