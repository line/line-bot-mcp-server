import { describe, it, expect } from "vitest";
import path from "path";
import fs from "fs";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";
import { connectTools } from "./helpers/tool-harness.js";

const skillsRoot = path.resolve(import.meta.dirname, "..", "skills");
const richMenuSkill = fs.readFileSync(
  path.join(skillsRoot, "line-rich-menu", "SKILL.md"),
  "utf8",
);

const FULL_SIZE = { width: 2500, height: 1686 };

type Bounds = { x: number; y: number; width: number; height: number };

/** Read the "N button(s)" layout tables out of the skill. */
function readLayouts(skill: string): Map<number, Bounds[]> {
  const layouts = new Map<number, Bounds[]>();
  const sections = skill.split(/^### (\d+) buttons?$/m);
  // split() yields [before, count, body, count, body, ...]
  for (let index = 1; index < sections.length; index += 2) {
    const body = sections[index + 1].split(/^#{1,3} /m)[0];
    const bounds = [...body.matchAll(/^\| \d+ \| ([\d, ]+) \|$/gm)].map(row => {
      const [x, y, width, height] = row[1].split(",").map(Number);
      return { x, y, width, height };
    });
    layouts.set(Number(sections[index]), bounds);
  }
  return layouts;
}

const overlaps = (a: Bounds, b: Bounds) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

describe("skills served over MCP", () => {
  it("loads every skill in the skills directory without problems", async () => {
    const warnings: unknown[] = [];
    await loadSkills(skillsRoot, {
      strict: true,
      onWarning: warning => warnings.push(warning),
    });

    expect(warnings).toEqual([]);
  });

  it("serves the rich menu skill as a skill:// resource", async () => {
    const skills = await loadSkills(skillsRoot);
    const harness = await connectTools(server => skills.attach(server));

    try {
      const result = await harness.client.readResource({
        uri: "skill://line-rich-menu/SKILL.md",
      });

      const content = result.contents[0] as { uri: string; text: string };
      expect(content.uri).toBe("skill://line-rich-menu/SKILL.md");
      expect(content.text).toBe(richMenuSkill);
    } finally {
      await harness.close();
    }
  });
});

describe("line-rich-menu skill", () => {
  it("has the name of its folder in the frontmatter", () => {
    expect(richMenuSkill).toMatch(/^---\nname: line-rich-menu\n/);
    expect(richMenuSkill).toMatch(/^description: .{40,}$/m);
  });

  it.each([
    "create_rich_menu_from_image",
    "create_rich_menu",
    "set_rich_menu_default",
    "cancel_rich_menu_default",
    "get_rich_menu_assignment",
    "get_rich_menu_list",
    "delete_rich_menu",
    "set_rich_menu_alias",
    "get_rich_menu_alias_list",
  ])("mentions the %s tool", tool => {
    expect(richMenuSkill).toContain(`\`${tool}\``);
  });

  it("states the same image limits as the tool enforces", () => {
    expect(richMenuSkill).toContain("800 to 2500 px");
    expect(richMenuSkill).toContain("250 px or more");
    expect(richMenuSkill).toContain("1.45 or more");
    expect(richMenuSkill).toContain("1 MB or less");
  });

  it("asks for confirmation before showing a menu to everyone", () => {
    expect(richMenuSkill).toMatch(/ask the user before/i);
  });

  const layouts = readLayouts(richMenuSkill);

  it("documents layouts for 1 to 6 buttons", () => {
    expect([...layouts.keys()]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it.each([1, 2, 3, 4, 5, 6])(
    "gives %i areas that tile a 2500x1686 image exactly",
    count => {
      const bounds = layouts.get(count)!;

      expect(bounds).toHaveLength(count);

      for (const area of bounds) {
        expect(area.x).toBeGreaterThanOrEqual(0);
        expect(area.y).toBeGreaterThanOrEqual(0);
        expect(area.width).toBeGreaterThan(0);
        expect(area.height).toBeGreaterThan(0);
        expect(area.x + area.width).toBeLessThanOrEqual(FULL_SIZE.width);
        expect(area.y + area.height).toBeLessThanOrEqual(FULL_SIZE.height);
      }

      for (let i = 0; i < bounds.length; i++) {
        for (let j = i + 1; j < bounds.length; j++) {
          expect(overlaps(bounds[i], bounds[j])).toBe(false);
        }
      }

      const covered = bounds.reduce(
        (sum, area) => sum + area.width * area.height,
        0,
      );
      expect(covered).toBe(FULL_SIZE.width * FULL_SIZE.height);
    },
  );
});
