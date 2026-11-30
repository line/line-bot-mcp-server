import { McpServer } from "@modelcontextprotocol/server";
import { LineBotClient } from "@line/bot-sdk";
import { z } from "zod";
import {
  createErrorResponse,
  createSuccessResponse,
} from "../common/response.js";
import { isNotFound } from "../common/lineApiError.js";
import { AbstractTool } from "./AbstractTool.js";

export default class SetRichMenuAlias extends AbstractTool {
  private client: LineBotClient;

  constructor(client: LineBotClient) {
    super();
    this.client = client;
  }

  register(server: McpServer) {
    server.registerTool(
      "set_rich_menu_alias",
      {
        title: "Set Rich Menu Alias",
        description:
          "Point a rich menu alias at a rich menu. The alias is created if it does not exist, and moved if it points at another rich menu. Aliases are what a richmenuswitch action refers to, so this is how tab-style rich menus are wired together and how one tab is replaced with a new image.",
        inputSchema: z.object({
          richMenuAliasId: z
            .string()
            .min(1)
            .max(32)
            .describe(
              "The alias ID, unique in the LINE Official Account. Up to 32 characters.",
            ),
          richMenuId: z
            .string()
            .min(1)
            .describe("The ID of the rich menu the alias should point at."),
        }),
        annotations: {
          destructiveHint: true,
        },
      },
      async ({ richMenuAliasId, richMenuId }) => {
        let previousRichMenuId: string | null;
        try {
          const existing = await this.client.getRichMenuAlias(richMenuAliasId);
          previousRichMenuId = existing.richMenuId;
        } catch (error: unknown) {
          if (!isNotFound(error)) {
            return createErrorResponse(
              `Failed to look up rich menu alias: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
          previousRichMenuId = null;
        }

        try {
          let action: "created" | "updated" | "unchanged";
          if (previousRichMenuId === null) {
            await this.client.createRichMenuAlias({
              richMenuAliasId,
              richMenuId,
            });
            action = "created";
          } else if (previousRichMenuId === richMenuId) {
            action = "unchanged";
          } else {
            await this.client.updateRichMenuAlias(richMenuAliasId, {
              richMenuId,
            });
            action = "updated";
          }

          return createSuccessResponse({
            richMenuAliasId,
            richMenuId,
            action,
            previousRichMenuId,
          });
        } catch (error: unknown) {
          return createErrorResponse(
            `Failed to set rich menu alias: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      },
    );
  }
}
