import { McpServer } from "@modelcontextprotocol/server";
import { LineBotClient } from "@line/bot-sdk";
import { z } from "zod";
import {
  createErrorResponse,
  createSuccessResponse,
} from "../common/response.js";
import { AbstractTool } from "./AbstractTool.js";

export default class DeleteRichMenuAlias extends AbstractTool {
  private client: LineBotClient;

  constructor(client: LineBotClient) {
    super();
    this.client = client;
  }

  register(server: McpServer) {
    server.registerTool(
      "delete_rich_menu_alias",
      {
        title: "Delete Rich Menu Alias",
        description:
          "Delete a rich menu alias. The rich menu it points at is not deleted.",
        inputSchema: z.object({
          richMenuAliasId: z
            .string()
            .min(1)
            .describe("The ID of the rich menu alias to delete."),
        }),
        annotations: {
          destructiveHint: true,
        },
      },
      async ({ richMenuAliasId }) => {
        try {
          const response =
            await this.client.deleteRichMenuAlias(richMenuAliasId);
          return createSuccessResponse(response);
        } catch (error: unknown) {
          return createErrorResponse(
            `Failed to delete rich menu alias: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      },
    );
  }
}
