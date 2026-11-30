import { McpServer } from "@modelcontextprotocol/server";
import { LineBotClient } from "@line/bot-sdk";
import { z } from "zod";
import {
  createErrorResponse,
  createSuccessResponse,
} from "../common/response.js";
import { AbstractTool } from "./AbstractTool.js";

export default class GetRichMenuAliasList extends AbstractTool {
  private client: LineBotClient;

  constructor(client: LineBotClient) {
    super();
    this.client = client;
  }

  register(server: McpServer) {
    server.registerTool(
      "get_rich_menu_alias_list",
      {
        title: "Get Rich Menu Alias List",
        description:
          "Get the list of rich menu aliases and the rich menu each alias points at.",
        inputSchema: z.object({}),
        annotations: {
          readOnlyHint: true,
        },
      },
      async () => {
        try {
          const response = await this.client.getRichMenuAliasList();
          return createSuccessResponse(response);
        } catch (error: unknown) {
          return createErrorResponse(
            `Failed to get rich menu alias list: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      },
    );
  }
}
