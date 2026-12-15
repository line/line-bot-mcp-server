import { readFile } from "node:fs/promises";
import { Marp } from "@marp-team/marp-core";
import { describe, expect, it } from "vitest";

describe("rich menu templates with the installed Marp renderer", () => {
  it.each([1, 2, 3, 4, 5, 6])(
    "renders template-0%i with its labels and layout styles",
    async actionCount => {
      const template = new URL(
        `../../richmenu-template/template-0${actionCount}.md`,
        import.meta.url,
      );
      let markdown = await readFile(template, "utf8");
      const labels = Array.from(
        { length: actionCount },
        (_, index) => `メニュー ${index + 1}`,
      );
      for (const [index, label] of labels.entries()) {
        markdown = markdown.replace(
          `<h3>item0${index + 1}</h3>`,
          `<h3>${label}</h3>`,
        );
      }

      // These templates need only the lightweight renderer, without math or code plugins.
      const { html, css } = new Marp().render(markdown);

      expect(html).toContain('viewBox="0 0 1280 720"');
      expect(html).toContain('<div class="columns-container">');
      expect(html.match(/<h3>/g)).toHaveLength(actionCount);
      for (const label of labels) {
        expect(html).toContain(`<h3>${label}</h3>`);
      }
      expect(html).not.toMatch(/item0[1-6]/);
      expect(css).toContain(".columns-container");
      expect(css).toContain(`.column-item-0${actionCount}`);
      expect(css).toContain("display:flex");
      expect(css).toContain("background-color:orange");
    },
  );
});
