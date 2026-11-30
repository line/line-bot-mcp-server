import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createMockLineBotClient } from "../helpers/mock-line-clients.js";
import {
  callTool,
  connectTools,
  jsonOf,
  textOf,
} from "../helpers/tool-harness.js";
import GetRichMenuAliasList from "../../src/tools/getRichMenuAliasList.js";
import DeleteRichMenuAlias from "../../src/tools/deleteRichMenuAlias.js";

describe("rich menu alias list and delete tools", () => {
  let harness: Awaited<ReturnType<typeof connectTools>>;
  let mockLineClient: ReturnType<typeof createMockLineBotClient>;

  beforeEach(async () => {
    mockLineClient = createMockLineBotClient();
    harness = await connectTools(server => {
      new GetRichMenuAliasList(mockLineClient).register(server);
      new DeleteRichMenuAlias(mockLineClient).register(server);
    });
  });

  afterEach(async () => {
    await harness.close();
  });

  describe("get_rich_menu_alias_list", () => {
    it("returns the aliases and the rich menus they point at", async () => {
      const aliases = {
        aliases: [
          { richMenuAliasId: "menu-tab-a", richMenuId: "richmenu-a" },
          { richMenuAliasId: "menu-tab-b", richMenuId: "richmenu-b" },
        ],
      };
      vi.mocked(mockLineClient.getRichMenuAliasList).mockResolvedValue(
        aliases as never,
      );

      const result = await callTool(harness.client, "get_rich_menu_alias_list");

      expect(result.isError).toBeFalsy();
      expect(jsonOf(result)).toEqual(aliases);
    });

    it("returns an empty list when there are no aliases", async () => {
      vi.mocked(mockLineClient.getRichMenuAliasList).mockResolvedValue({
        aliases: [],
      } as never);

      const result = await callTool(harness.client, "get_rich_menu_alias_list");

      expect(jsonOf(result)).toEqual({ aliases: [] });
    });

    it("returns an error when LINE fails", async () => {
      vi.mocked(mockLineClient.getRichMenuAliasList).mockRejectedValue(
        new Error("boom"),
      );

      const result = await callTool(harness.client, "get_rich_menu_alias_list");

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain(
        "Failed to get rich menu alias list: boom",
      );
    });
  });

  describe("delete_rich_menu_alias", () => {
    it("deletes the alias and leaves rich menus alone", async () => {
      vi.mocked(mockLineClient.deleteRichMenuAlias).mockResolvedValue(
        {} as never,
      );

      const result = await callTool(harness.client, "delete_rich_menu_alias", {
        richMenuAliasId: "menu-tab-a",
      });

      expect(result.isError).toBeFalsy();
      expect(mockLineClient.deleteRichMenuAlias).toHaveBeenCalledWith(
        "menu-tab-a",
      );
      expect(mockLineClient.deleteRichMenu).not.toHaveBeenCalled();
    });

    it("returns an error when LINE fails", async () => {
      vi.mocked(mockLineClient.deleteRichMenuAlias).mockRejectedValue(
        new Error("alias not found"),
      );

      const result = await callTool(harness.client, "delete_rich_menu_alias", {
        richMenuAliasId: "menu-tab-x",
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain(
        "Failed to delete rich menu alias: alias not found",
      );
    });

    it("rejects an empty alias ID without calling LINE", async () => {
      const result = await callTool(harness.client, "delete_rich_menu_alias", {
        richMenuAliasId: "",
      });

      expect(result.isError).toBe(true);
      expect(mockLineClient.deleteRichMenuAlias).not.toHaveBeenCalled();
    });
  });
});
