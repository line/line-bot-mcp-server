import { describe, it, expect } from "vitest";
import path from "path";
import fs from "fs";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";

const skillsRoot = path.resolve(import.meta.dirname, "..", "skills");

describe("skills served over MCP", () => {
  it("loads every skill in the skills directory without problems", async () => {
    const warnings: unknown[] = [];
    await loadSkills(skillsRoot, {
      strict: true,
      onWarning: warning => warnings.push(warning),
    });

    expect(warnings).toEqual([]);
  });

  it("describes the tools that the rich menu skill relies on", () => {
    const skill = fs.readFileSync(
      path.join(skillsRoot, "line-rich-menu", "SKILL.md"),
      "utf8",
    );

    for (const tool of [
      "create_rich_menu_from_image",
      "set_rich_menu_default",
      "get_rich_menu_assignment",
      "delete_rich_menu",
    ]) {
      expect(skill).toContain(tool);
    }
  });
});
